import { getAtervesSdk } from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.waifu2x";

export type Waifu2xModelId =
  | "models-upconv_7_anime_style_art_rgb"
  | "models-cunet"
  | "models-upconv_7_photo";

export type Waifu2xScale = 1 | 2 | 4 | 8 | 16 | 32;
export type Waifu2xNoise = -1 | 0 | 1 | 2 | 3;

export interface Waifu2xJobRequest {
  inputPaths: string[];
  outputFilename?: string | null;
  scale: Waifu2xScale;
  noise: Waifu2xNoise;
  model: Waifu2xModelId;
  tta: boolean;
  tileSize: number;
  gpuId?: number | null;
}

const VALID_MODELS = new Set<string>([
  "models-upconv_7_anime_style_art_rgb",
  "models-cunet",
  "models-upconv_7_photo",
]);

const NATIVE_EXTS = new Set(["png", "jpg", "jpeg", "webp"]);

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileNameOf(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || "image.png";
}

function stemOf(filePath: string): string {
  const name = fileNameOf(filePath);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function extOf(filePath: string): string {
  const name = fileNameOf(filePath);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function parsePercentFromLine(line: string): number | null {
  for (const token of line.split(/\s+/)) {
    if (token.endsWith("%")) {
      const val = Number(token.slice(0, -1));
      if (Number.isFinite(val)) {
        return Math.max(0, Math.min(100, Math.round(val)));
      }
    }
  }
  return null;
}

export async function runWaifu2xJob(req: Waifu2xJobRequest): Promise<string> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) {
    return `W2X-preview-${Date.now()}`;
  }

  if (req.inputPaths.length === 0) {
    throw new Error("No input images provided");
  }
  if (![1, 2, 4, 8, 16, 32].includes(req.scale)) {
    throw new Error("Scale must be one of 1, 2, 4, 8, 16, or 32");
  }
  if (![-1, 0, 1, 2, 3].includes(req.noise)) {
    throw new Error("Denoise level must be between -1 and 3");
  }
  if (!VALID_MODELS.has(req.model)) {
    throw new Error(`Unsupported Waifu2x model: ${req.model}`);
  }
  if (req.scale === 1 && req.model !== "models-cunet") {
    throw new Error("1x denoise-only mode is only supported by models-cunet");
  }

  const binInfo = await sdk.process.getBinariesInfo(PLUGIN_ID);
  if (!binInfo.tools.waifu2xFound || !binInfo.waifu2xDir) {
    throw new Error(
      "waifu2x-ncnn-vulkan not found. Configure its path in Settings -> Tools & Binaries."
    );
  }
  if (
    binInfo.tools.waifu2xModels.length > 0 &&
    !binInfo.tools.waifu2xModels.includes(req.model)
  ) {
    throw new Error(
      `Model directory '${req.model}' was not found beside ${binInfo.tools.waifu2xPath}`
    );
  }

  const customName =
    req.inputPaths.length === 1 && req.outputFilename?.trim()
      ? req.outputFilename.trim()
      : null;

  const targets: Array<{ inputPath: string; outputPath: string }> = [];
  for (const inputPath of req.inputPaths) {
    let desiredName: string;
    let forceUnique: boolean;
    if (customName) {
      desiredName = customName.toLowerCase().endsWith(".png")
        ? customName
        : `${customName}.png`;
      forceUnique = false;
    } else {
      const stem = stemOf(inputPath);
      desiredName =
        req.scale === 1 ? `${stem}_denoise.png` : `${stem}_${req.scale}x.png`;
      forceUnique = true;
    }
    const outputPath = await sdk.process.siblingOutputPath(
      PLUGIN_ID,
      inputPath,
      desiredName,
      forceUnique
    );
    targets.push({ inputPath, outputPath });
  }

  const jobId = `W2X-${Date.now()}`;
  const total = targets.length;
  const labelTarget =
    total === 1
      ? fileNameOf(targets[0].outputPath)
      : `${total} images (${req.scale}x)`;

  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile: labelTarget,
    outputPath: targets[targets.length - 1].outputPath,
    progress: 2,
    status: "running",
    detail: `${req.model} · ${req.scale}x`,
  });

  const modelDir = `${binInfo.waifu2xDir.replace(/[\\/]+$/, "")}/${req.model}`;
  let totalOutputBytes = 0;
  let lastProgress = 2;

  for (let idx = 0; idx < targets.length; idx += 1) {
    const { inputPath, outputPath } = targets[idx];
    const ext = extOf(inputPath);
    let tempFileName: string | null = null;
    let effectiveInput = inputPath;

    try {
      if (!NATIVE_EXTS.has(ext)) {
        tempFileName = `w2x_${jobId}_${idx}.png`;
        const tmpPath = await sdk.process.tempFilePath(PLUGIN_ID, tempFileName);
        const dec = await sdk.process.exec(PLUGIN_ID, "ffmpeg", [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          inputPath,
          "-frames:v",
          "1",
          tmpPath,
        ]);
        if (!dec.success) {
          throw new Error(
            dec.stderr.trim() || "FFmpeg failed to decode image for Waifu2x"
          );
        }
        effectiveInput = tmpPath;
      }

      const args = [
        "-v",
        "-i",
        effectiveInput,
        "-o",
        outputPath,
        "-n",
        String(req.noise),
        "-s",
        String(req.scale),
        "-m",
        modelDir,
        "-f",
        "png",
      ];
      if (req.tileSize >= 32) {
        args.push("-t", String(req.tileSize));
      }
      if (req.gpuId !== null && req.gpuId !== undefined) {
        args.push("-g", String(req.gpuId));
      }
      if (req.tta) {
        args.push("-x");
      }

      const errLines: string[] = [];
      const res = await sdk.process.spawnStream(
        PLUGIN_ID,
        "waifu2x-ncnn-vulkan",
        args,
        {
          onStderrLine: (line) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            const filePct = parsePercentFromLine(trimmed);
            if (filePct !== null) {
              const overall = Math.min(
                99,
                Math.max(2, Math.round(((idx + filePct / 100) / total) * 98))
              );
              if (overall !== lastProgress) {
                lastProgress = overall;
                void sdk.jobs.emit(PLUGIN_ID, {
                  id: jobId,
                  targetFile: labelTarget,
                  outputPath,
                  progress: overall,
                  status: "running",
                  detail:
                    total > 1
                      ? `Image ${idx + 1}/${total} · ${filePct}%`
                      : `${filePct}%`,
                });
              }
            } else {
              errLines.push(trimmed);
            }
          },
        },
        { cwd: { mode: "binaryDir" }, splitCr: true }
      );

      if (!res.success) {
        const detail =
          res.errorMessage ||
          errLines.slice(-3).join(" | ") ||
          `waifu2x-ncnn-vulkan exited with code ${res.exitCode}`;
        await sdk.jobs.emit(PLUGIN_ID, {
          id: jobId,
          targetFile: labelTarget,
          outputPath,
          progress: 0,
          status: "error",
          detail,
        });
        throw new Error(detail);
      }

      const sz = await sdk.process.fileSize(PLUGIN_ID, outputPath).catch(() => null);
      if (sz !== null) totalOutputBytes += sz;
    } finally {
      if (tempFileName) {
        await sdk.process.removeTempFile(PLUGIN_ID, tempFileName).catch(() => {});
      }
    }
  }

  const lastTarget = targets[targets.length - 1];
  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile: labelTarget,
    outputPath: lastTarget.outputPath,
    progress: 100,
    status: "done",
    detail: totalOutputBytes > 0 ? fmtSize(totalOutputBytes) : "Done",
  });

  // Rich toast with Compare (when aterves.compare is enabled) & Open actions
  const actions: Array<{ label: string; accent?: boolean; run: () => void }> = [];
  if (total === 1 && sdk.runtime.isPluginEnabled("aterves.compare")) {
    actions.push({
      label: "Compare",
      accent: true,
      run: () => {
        sdk.events.emit("compare:open", {
          left: lastTarget.inputPath,
          right: lastTarget.outputPath,
        });
      },
    });
  }
  actions.push({
    label: "Open",
    run: () => {
      sdk.events.emit("workspace:open-file-path", {
        path: lastTarget.outputPath,
      });
    },
  });

  sdk.notifications.notify({
    level: "success",
    category: "media",
    source: "Waifu2x Enlarge",
    title:
      total === 1
        ? `Enlarged ${fileNameOf(lastTarget.outputPath)} (${req.scale}×)`
        : `Enlarged ${total} images (${req.scale}×)`,
    message: totalOutputBytes > 0 ? fmtSize(totalOutputBytes) : undefined,
    actions,
  });

  return jobId;
}
