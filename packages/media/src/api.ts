import { getAtervesSdk } from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.media";

export interface FfmpegJobRequest {
  inputPath: string;
  outputFilename: string;
  mode: "ui" | "raw";
  targetMb?: number | null;
  format?: string | null;
  crf?: number | null;
  audioBitrateKbps?: number | null;
  maxHeight?: number | null;
  fps?: number | null;
  muteAudio?: boolean | null;
  rawArgs?: string | null;
}

export interface ImageJobRequest {
  inputPath: string;
  outputFilename: string;
  format: "webp" | "jpg" | "png" | "avif";
  quality: number;
  lossless: boolean;
  resizeWidth?: number | null;
  resizeHeight?: number | null;
  keepAspect: boolean;
  stripMetadata: boolean;
  grayscale: boolean;
  rawArgs?: string | null;
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function splitCliArgs(raw: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) args.push(current);
  return args;
}

function buildFfmpegArgs(
  req: FfmpegJobRequest,
  outputPath: string,
  durationSec: number | null
): string[] {
  const base = ["-y", "-hide_banner", "-loglevel", "error"];

  if (req.mode === "raw") {
    const raw = (req.rawArgs ?? "").trim();
    const tokens = splitCliArgs(raw);
    const hasPlaceholders = tokens.some(
      (t) => t.includes("{input}") || t.includes("{output}")
    );
    if (hasPlaceholders) {
      return [
        ...base,
        ...tokens.map((t) =>
          t.replace(/\{input\}/g, req.inputPath).replace(/\{output\}/g, outputPath)
        ),
        "-progress",
        "pipe:1",
        "-nostats",
      ];
    }
    return [
      ...base,
      "-i",
      req.inputPath,
      ...tokens,
      "-progress",
      "pipe:1",
      "-nostats",
      outputPath,
    ];
  }

  const fmt = (req.format || "mp4_h264").toLowerCase();
  const audioKbps = Math.max(32, Math.min(512, Math.round(req.audioBitrateKbps ?? 128)));
  const muteAudio = Boolean(req.muteAudio);
  const args = [...base, "-i", req.inputPath];

  const isAudioOnly =
    fmt === "mp3" || fmt === "opus" || fmt === "wav" || fmt === "flac";

  if (isAudioOnly) {
    args.push("-vn");
    if (fmt === "mp3") args.push("-c:a", "libmp3lame", "-b:a", `${audioKbps}k`);
    else if (fmt === "opus") args.push("-c:a", "libopus", "-b:a", `${audioKbps}k`);
    else if (fmt === "wav") args.push("-c:a", "pcm_s16le");
    else args.push("-c:a", "flac");
  } else {
    const vf: string[] = [];
    if (req.maxHeight && req.maxHeight > 0) {
      vf.push(`scale=-2:'min(${Math.round(req.maxHeight)},ih)'`);
    }
    if (req.fps && req.fps > 0) {
      vf.push(`fps=${Math.round(req.fps)}`);
    }

    if (fmt === "gif") {
      const gifFilters = [...vf];
      if (!req.fps || req.fps <= 0) gifFilters.push("fps=15");
      gifFilters.push("split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse");
      args.push("-vf", gifFilters.join(","), "-loop", "0");
    } else {
      if (vf.length > 0) args.push("-vf", vf.join(","));

      if (fmt === "mp4_h265") {
        args.push("-c:v", "libx265", "-pix_fmt", "yuv420p");
      } else if (fmt === "webm_vp9") {
        args.push("-c:v", "libvpx-vp9");
      } else {
        args.push("-c:v", "libx264", "-pix_fmt", "yuv420p");
      }

      if (req.targetMb && req.targetMb > 0 && durationSec && durationSec > 0.2) {
        // Reserve ~5% container overhead and subtract audio bitrate
        const totalKbps = (req.targetMb * 8192 * 0.95) / durationSec;
        const audioShare = muteAudio ? 0 : audioKbps;
        const videoKbps = Math.max(120, Math.floor(totalKbps - audioShare));
        args.push(
          "-b:v",
          `${videoKbps}k`,
          "-maxrate",
          `${Math.round(videoKbps * 1.2)}k`,
          "-bufsize",
          `${Math.round(videoKbps * 2)}k`
        );
      } else {
        const crf = Math.max(14, Math.min(40, Math.round(req.crf ?? 24)));
        args.push("-crf", String(crf));
        if (fmt === "webm_vp9") args.push("-b:v", "0");
      }

      if (muteAudio) {
        args.push("-an");
      } else if (fmt === "webm_vp9") {
        args.push("-c:a", "libopus", "-b:a", `${audioKbps}k`);
      } else {
        args.push("-c:a", "aac", "-b:a", `${audioKbps}k`);
      }

      if (fmt.startsWith("mp4")) {
        args.push("-movflags", "+faststart");
      }
    }
  }

  args.push("-progress", "pipe:1", "-nostats", outputPath);
  return args;
}

export async function runFfmpegJob(req: FfmpegJobRequest): Promise<string> {
  const sdk = getAtervesSdk();
  const outputPath = await sdk.process.siblingOutputPath(
    PLUGIN_ID,
    req.inputPath,
    req.outputFilename,
    false
  );
  const jobId = `JOB-${Date.now()}`;
  const targetFile = req.outputFilename;

  let durationSec: number | null = null;
  try {
    const probed = await sdk.media.probe(jobId, req.inputPath);
    durationSec = probed?.durationSec ?? null;
  } catch {
    // non-fatal
  }

  const args = buildFfmpegArgs(req, outputPath, durationSec);

  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile,
    outputPath,
    progress: 4,
    status: "running",
    detail: "Starting FFmpeg…",
  });

  let lastPct = 4;
  let lastErr = "";

  const res = await sdk.process.spawnStream(
    PLUGIN_ID,
    "ffmpeg",
    args,
    {
      onStdoutLine: (line) => {
        if (line.startsWith("out_time_us=")) {
          const us = Number(line.slice("out_time_us=".length).trim());
          if (Number.isFinite(us) && durationSec && durationSec > 0) {
            const pct = Math.min(
              99,
              Math.max(5, Math.round(((us / 1_000_000) / durationSec) * 100))
            );
            if (pct !== lastPct) {
              lastPct = pct;
              void sdk.jobs.emit(PLUGIN_ID, {
                id: jobId,
                targetFile,
                outputPath,
                progress: pct,
                status: "running",
                detail: null,
              });
            }
          }
        }
      },
      onStderrLine: (line) => {
        if (line.trim()) lastErr = line.trim();
      },
    },
    { splitCr: false }
  );

  if (!res.success) {
    const detail =
      res.errorMessage || lastErr || `FFmpeg exited with code ${res.exitCode}`;
    await sdk.jobs.emit(PLUGIN_ID, {
      id: jobId,
      targetFile,
      outputPath,
      progress: 0,
      status: "error",
      detail,
    });
    throw new Error(detail);
  }

  const outBytes = await sdk.process.fileSize(PLUGIN_ID, outputPath).catch(() => null);
  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile,
    outputPath,
    progress: 100,
    status: "done",
    detail: outBytes !== null ? fmtSize(outBytes) : "Done",
  });

  return jobId;
}

function buildImageArgs(req: ImageJobRequest, outputPath: string): string[] {
  const base = ["-y", "-hide_banner", "-loglevel", "error", "-i", req.inputPath];

  if (req.rawArgs && req.rawArgs.trim()) {
    return [...base, ...splitCliArgs(req.rawArgs.trim()), "-frames:v", "1", outputPath];
  }

  const args = [...base];
  const vf: string[] = [];

  const rw = req.resizeWidth && req.resizeWidth > 0 ? Math.round(req.resizeWidth) : null;
  const rh = req.resizeHeight && req.resizeHeight > 0 ? Math.round(req.resizeHeight) : null;

  if (rw || rh) {
    if (req.keepAspect) {
      if (rw && rh) {
        vf.push(
          `scale=${rw}:${rh}:force_original_aspect_ratio=decrease:flags=lanczos`
        );
      } else if (rw) {
        vf.push(`scale=${rw}:-1:flags=lanczos`);
      } else if (rh) {
        vf.push(`scale=-1:${rh}:flags=lanczos`);
      }
    } else {
      vf.push(`scale=${rw ?? -1}:${rh ?? -1}:flags=lanczos`);
    }
  }

  if (req.grayscale) {
    vf.push("format=gray");
  }

  if (vf.length > 0) {
    args.push("-vf", vf.join(","));
  }

  if (req.stripMetadata) {
    args.push("-map_metadata", "-1");
  }

  const q = Math.max(10, Math.min(100, Math.round(req.quality)));
  if (req.format === "webp") {
    args.push("-c:v", "libwebp");
    if (req.lossless) args.push("-lossless", "1");
    else args.push("-quality", String(q));
  } else if (req.format === "jpg") {
    // FFmpeg mjpeg qscale: 2 (best) .. 31 (worst)
    const qscale = Math.max(2, Math.min(31, Math.round(31 - (q / 100) * 29)));
    args.push("-q:v", String(qscale));
  } else if (req.format === "png") {
    args.push("-c:v", "png", "-compression_level", "9");
  } else if (req.format === "avif") {
    const crf = Math.max(4, Math.min(60, Math.round(63 - (q / 100) * 55)));
    args.push("-c:v", "libaom-av1", "-still-picture", "1", "-crf", String(crf));
  }

  args.push("-frames:v", "1", outputPath);
  return args;
}

export async function runImageJob(req: ImageJobRequest): Promise<string> {
  const sdk = getAtervesSdk();
  const outputPath = await sdk.process.siblingOutputPath(
    PLUGIN_ID,
    req.inputPath,
    req.outputFilename,
    false
  );
  const jobId = `IMG-${Date.now()}`;
  const targetFile = req.outputFilename;

  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile,
    outputPath,
    progress: 15,
    status: "running",
    detail: `Converting to ${req.format.toUpperCase()}…`,
  });

  const args = buildImageArgs(req, outputPath);
  const res = await sdk.process.exec(PLUGIN_ID, "ffmpeg", args);

  if (!res.success) {
    const detail =
      res.stderr.trim() ||
      (!res.binaryFound
        ? "ffmpeg was not found. Configure it in Settings -> Tools & Binaries."
        : `FFmpeg exited with code ${res.exitCode}`);
    await sdk.jobs.emit(PLUGIN_ID, {
      id: jobId,
      targetFile,
      outputPath,
      progress: 0,
      status: "error",
      detail,
    });
    throw new Error(detail);
  }

  const outBytes = await sdk.process.fileSize(PLUGIN_ID, outputPath).catch(() => null);
  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile,
    outputPath,
    progress: 100,
    status: "done",
    detail: outBytes !== null ? fmtSize(outBytes) : "Done",
  });

  return jobId;
}
