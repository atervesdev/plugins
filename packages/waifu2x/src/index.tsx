import {
  getAtervesSdk,
  type ModuleRuntimeContext,
  type WorkspaceItem,
} from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  runWaifu2xJob,
  type Waifu2xJobRequest,
  type Waifu2xModelId,
  type Waifu2xNoise,
  type Waifu2xScale,
} from "./api";
import { Waifu2xModal } from "./Waifu2xModal";

const sdk = getAtervesSdk();

export const WAIFU2X_MODAL_ID = "aterves.waifu2x:enlarge";

let latestCtx: ModuleRuntimeContext | null = null;
let unsubOpen: (() => void) | null = null;

async function executeWaifu2xJob(
  req: Waifu2xJobRequest,
  ctx?: ModuleRuntimeContext | null
): Promise<void> {
  if (!sdk.runtime.isTauri()) {
    ctx?.reportJob({
      id: `W2X-${Date.now()}`,
      moduleId: PLUGIN_ID,
      label: "done",
      targetFile: req.outputFilename ?? `${req.inputPaths.length} images`,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runWaifu2xJob(req);
    void ctx?.refreshWorkspace();
  } catch (err) {
    sdk.notifications.error("Waifu2x enlargement failed", err, {
      category: "media",
      source: "Waifu2x Enlarge",
    });
  }
}

function resolveTargetImages(
  item: WorkspaceItem,
  ctx: ModuleRuntimeContext
): WorkspaceItem[] {
  const selectedImages = ctx.items.filter(
    (it) => ctx.selectedIds.includes(it.id) && it.category === "image"
  );
  if (
    selectedImages.length > 1 &&
    selectedImages.some((it) => it.id === item.id)
  ) {
    return selectedImages;
  }
  return [item];
}

function runQuickWaifu2xPreset(
  targets: WorkspaceItem[],
  model: Waifu2xModelId,
  scale: Waifu2xScale,
  noise: Waifu2xNoise,
  ctx: ModuleRuntimeContext
): void {
  void executeWaifu2xJob(
    {
      inputPaths: targets.map((t) => t.path),
      outputFilename: null,
      scale,
      noise,
      model,
      tta: false,
      tileSize: 0,
      gpuId: null,
    },
    ctx
  );
}

function bindEvents() {
  if (unsubOpen) return;
  unsubOpen = sdk.events.on("waifu2x:open", (payload) => {
    if (!latestCtx || !payload) return;
    const raw = payload as WorkspaceItem | WorkspaceItem[] | { items?: WorkspaceItem[]; item?: WorkspaceItem };
    let items: WorkspaceItem[] = [];
    if (Array.isArray(raw)) items = raw;
    else if ("items" in raw && Array.isArray(raw.items)) items = raw.items;
    else if ("item" in raw && raw.item) items = [raw.item];
    else if ("path" in raw) items = [raw as WorkspaceItem];
    if (items.length === 0) return;
    latestCtx.openModal(WAIFU2X_MODAL_ID, items);
  });
}

bindEvents();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.WAIFU2X",
  apiVersion: 1,
  order: 9.5,
  category: "editors",
  name: "Waifu2x Enlarge",
  jpName: "AIé«˜è§£åƒåº¦åŒ–",
  version: "1.0.0",
  author: "Aterves",
  enabled: true,

  onActivate: (ctx) => {
    if (ctx) latestCtx = ctx;
    bindEvents();
  },

  onDeactivate: () => {
    unsubOpen?.();
    unsubOpen = null;
    latestCtx = null;
  },

  inspectorActions: [
    {
      id: "inspector-waifu2x",
      label: "Enlarge (Waifu2x)...",
      labelKey: "ctxOpenWaifu2x",
      icon: "sparkles",
      categories: ["image"],
      order: 30,
      onClick: (item, ctx) => {
        latestCtx = ctx;
        ctx.openModal(WAIFU2X_MODAL_ID, [item]);
      },
    },
  ],

  contextActions: [
    {
      id: "cat-waifu2x",
      moduleId: PLUGIN_ID,
      labelKey: "ctxEnlarge",
      label: "Enlarge (Waifu2x)",
      accent: true,
      target: "item",
      categories: ["image"],
      group: "media",
      children: [
        {
          id: "waifu2x-2x-anime",
          moduleId: PLUGIN_ID,
          labelKey: "ctxEnlarge2xAnime",
          label: "2Ã— Illustration / Anime",
          shortcut: "2x",
          accent: true,
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-2x-photo",
          moduleId: PLUGIN_ID,
          labelKey: "ctxEnlarge2xPhoto",
          label: "2Ã— Photo",
          shortcut: "2x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-2x-cunet",
          moduleId: PLUGIN_ID,
          labelKey: "ctxEnlarge2xCunet",
          label: "2Ã— General (CUNet)",
          shortcut: "2x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-4x-anime",
          moduleId: PLUGIN_ID,
          labelKey: "ctxEnlarge4xAnime",
          label: "4Ã— Illustration / Anime",
          shortcut: "4x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-1x-denoise",
          moduleId: PLUGIN_ID,
          labelKey: "ctxDenoise1x",
          label: "1Ã— Denoise (CUNet)",
          shortcut: "1x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "open-waifu2x-modal",
          moduleId: PLUGIN_ID,
          labelKey: "ctxOpenWaifu2x",
          label: "Custom Waifu2x Settingsâ€¦",
          accent: true,
          categories: ["image"],
          group: "media",
        },
      ],
    },
  ],

  onAction: (action, item, ctx) => {
    latestCtx = ctx;
    if (!item || item.category !== "image") return;
    const targets = resolveTargetImages(item, ctx);

    if (action.id === "open-waifu2x-modal") {
      ctx.openModal(WAIFU2X_MODAL_ID, targets);
    } else if (action.id === "waifu2x-2x-anime") {
      runQuickWaifu2xPreset(
        targets,
        "models-upconv_7_anime_style_art_rgb",
        2,
        1,
        ctx
      );
    } else if (action.id === "waifu2x-2x-photo") {
      runQuickWaifu2xPreset(targets, "models-upconv_7_photo", 2, 1, ctx);
    } else if (action.id === "waifu2x-2x-cunet") {
      runQuickWaifu2xPreset(targets, "models-cunet", 2, 1, ctx);
    } else if (action.id === "waifu2x-4x-anime") {
      runQuickWaifu2xPreset(
        targets,
        "models-upconv_7_anime_style_art_rgb",
        4,
        1,
        ctx
      );
    } else if (action.id === "waifu2x-1x-denoise") {
      runQuickWaifu2xPreset(targets, "models-cunet", 1, 2, ctx);
    }
  },

  renderModal: (ctx) => {
    latestCtx = ctx;
    if (ctx.activeModal?.id !== WAIFU2X_MODAL_ID) return null;
    const payload = ctx.activeModal.payload as
      | WorkspaceItem
      | WorkspaceItem[]
      | undefined;
    const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
    if (items.length === 0) return null;

    return (
      <Waifu2xModal
        t={ctx.t}
        items={items}
        onClose={ctx.closeModal}
        onSubmit={(req) => void executeWaifu2xJob(req, ctx)}
      />
    );
  },

  aiTools: [
    {
      name: "enlarge_image_waifu2x",
      description:
        "Enlarge or denoise an image in the active workspace to lossless PNG using waifu2x-ncnn-vulkan.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description: "Workspace-relative path of the input image.",
          },
          scale: {
            type: "number",
            enum: [1, 2, 4, 8],
            description: "Scale factor (default 2; use 1 with models-cunet for denoise-only).",
          },
          model: {
            type: "string",
            enum: [
              "models-upconv_7_anime_style_art_rgb",
              "models-cunet",
              "models-upconv_7_photo",
            ],
            description: "Waifu2x neural model directory.",
          },
          noise: {
            type: "number",
            enum: [-1, 0, 1, 2, 3],
            description: "Denoise strength (-1 = off, 1 = medium default).",
          },
          tta: {
            type: "boolean",
            description: "Enable Test-Time Augmentation for higher quality (~8x slower).",
          },
          output_filename: {
            type: "string",
            description: "Optional output .png filename.",
          },
        },
        required: ["rel_path"],
      },
      execute: async (args, { activeWorkspaceId }) => {
        const relPath = String(args.rel_path ?? "").trim();
        if (!relPath || !activeWorkspaceId) {
          return { ok: false, summary: "Missing rel_path or active workspace." };
        }
        const inputPath = await sdk
          .createPluginFs(PLUGIN_ID)
          .resolvePath(activeWorkspaceId, relPath);
        const scale = ([1, 2, 4, 8].includes(Number(args.scale))
          ? Number(args.scale)
          : 2) as Waifu2xScale;
        const rawModel = String(
          args.model ?? "models-upconv_7_anime_style_art_rgb"
        );
        const model = (
          rawModel === "models-cunet" ||
          rawModel === "models-upconv_7_photo" ||
          rawModel === "models-upconv_7_anime_style_art_rgb"
            ? rawModel
            : "models-upconv_7_anime_style_art_rgb"
        ) as Waifu2xModelId;
        const noise = ([-1, 0, 1, 2, 3].includes(Number(args.noise))
          ? Number(args.noise)
          : 1) as Waifu2xNoise;

        const jobId = await runWaifu2xJob({
          inputPaths: [inputPath],
          outputFilename:
            typeof args.output_filename === "string" && args.output_filename.trim()
              ? args.output_filename.trim()
              : null,
          scale: scale === 1 && model !== "models-cunet" ? 2 : scale,
          noise,
          model,
          tta: Boolean(args.tta),
          tileSize: 0,
          gpuId: null,
        });
        return {
          ok: true,
          summary: `Enlarged ${relPath} (${scale}x via ${model}, job ${jobId})`,
          data: { jobId },
        };
      },
    },
  ],

  docs: {
    summary:
      "AI image enlargement (2x-32x) and denoising powered by waifu2x-ncnn-vulkan.",
    capabilities: [
      "One-click 2x / 4x neural enlargement for illustrations, general art, and photos",
      "1x denoise-only mode with CUNet",
      "Batch enlargement for multi-selected images with lossless PNG output and Compare integration",
    ],
    aiContext:
      "Waifu2x Enlarge (aterves.waifu2x): AI image enlargement and denoising to lossless PNG via waifu2x-ncnn-vulkan.",
  },
});
