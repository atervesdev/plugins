import {
  getAtervesSdk,
  type ModuleRuntimeContext,
  type WorkspaceItem,
} from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  runFfmpegJob,
  runImageJob,
  type FfmpegJobRequest,
  type ImageJobRequest,
} from "./api";
import { ImageStudioModal } from "./ImageStudioModal";
import { MediaStudioModal } from "./MediaStudioModal";

const sdk = getAtervesSdk();

export const MEDIA_STUDIO_MODAL_ID = "aterves.media:ffmpeg-studio";
export const IMAGE_STUDIO_MODAL_ID = "aterves.media:image-studio";

interface MediaStudioPayload {
  item: WorkspaceItem;
  items?: WorkspaceItem[];
  targetMb?: number | null;
}

interface ImageStudioPayload {
  item: WorkspaceItem;
  items?: WorkspaceItem[];
}

let latestCtx: ModuleRuntimeContext | null = null;
let unsubs: Array<() => void> = [];

async function executeFfmpegJob(
  req: FfmpegJobRequest,
  ctx?: ModuleRuntimeContext | null
): Promise<void> {
  if (!sdk.runtime.isTauri()) {
    ctx?.reportJob({
      id: `job-${Date.now()}`,
      moduleId: PLUGIN_ID,
      label: "done",
      targetFile: req.outputFilename,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runFfmpegJob(req);
    void ctx?.refreshWorkspace();
  } catch (err) {
    sdk.notifications.error(`FFmpeg failed (${req.outputFilename})`, err, {
      category: "media",
      source: "FFmpeg Media",
    });
  }
}

async function executeImageJob(
  req: ImageJobRequest,
  ctx?: ModuleRuntimeContext | null
): Promise<void> {
  if (!sdk.runtime.isTauri()) {
    ctx?.reportJob({
      id: `img-${Date.now()}`,
      moduleId: PLUGIN_ID,
      label: "done",
      targetFile: req.outputFilename,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runImageJob(req);
    void ctx?.refreshWorkspace();
  } catch (err) {
    sdk.notifications.error(`Image conversion failed (${req.outputFilename})`, err, {
      category: "media",
      source: "FFmpeg Media",
    });
  }
}

function runQuickCompress(
  item: WorkspaceItem,
  targetMb: number,
  ctx: ModuleRuntimeContext
): void {
  const dot = item.name.lastIndexOf(".");
  const stem = dot > 0 ? item.name.slice(0, dot) : item.name;
  void executeFfmpegJob(
    {
      inputPath: item.path,
      outputFilename: `${stem}_${targetMb}mb.mp4`,
      mode: "ui",
      format: "mp4_h264",
      targetMb,
      audioBitrateKbps: 128,
    },
    ctx
  );
}

function bindEvents() {
  if (unsubs.length > 0) return;
  unsubs = [
    sdk.events.on("media:open-studio", (payload) => {
      const p = payload as MediaStudioPayload | WorkspaceItem | undefined;
      if (!p || !latestCtx) return;
      const normalized: MediaStudioPayload =
        "item" in p ? p : { item: p, items: [p] };
      if (!normalized.item) return;
      latestCtx.openModal(MEDIA_STUDIO_MODAL_ID, normalized);
    }),
    sdk.events.on("media:open-image-studio", (payload) => {
      const p = payload as ImageStudioPayload | WorkspaceItem | undefined;
      if (!p || !latestCtx) return;
      const normalized: ImageStudioPayload =
        "item" in p ? p : { item: p, items: [p] };
      if (!normalized.item) return;
      latestCtx.openModal(IMAGE_STUDIO_MODAL_ID, normalized);
    }),
    sdk.events.on("media:run-ffmpeg", (payload) => {
      const req = payload as FfmpegJobRequest | undefined;
      if (!req?.inputPath || !req?.outputFilename) return;
      void executeFfmpegJob(req, latestCtx);
    }),
  ];
}

bindEvents();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.MEDIA",
  apiVersion: 1,
  order: 9,
  category: "editors",
  name: "FFmpeg Media Studio",
  jpName: "æ˜ åƒåœ§ç¸®ãƒ»å¤‰æ›",
  version: "1.0.0",
  author: "Aterves",
  enabled: true,

  onActivate: (ctx) => {
    if (ctx) latestCtx = ctx;
    bindEvents();
  },

  onDeactivate: () => {
    for (const u of unsubs) u();
    unsubs = [];
    latestCtx = null;
  },

  inspectorActions: [
    {
      id: "inspector-ffmpeg-studio",
      label: "FFmpeg Studio...",
      labelKey: "ctxOpenFfmpegStudio",
      badge: "FFMPEG",
      icon: "film",
      categories: ["video", "audio"],
      accent: true,
      order: 10,
      onClick: (item, ctx) => {
        latestCtx = ctx;
        ctx.openModal(MEDIA_STUDIO_MODAL_ID, { item, items: [item] });
      },
    },
    {
      id: "inspector-compress-8mb",
      label: "Compress to 8 MB",
      labelKey: "ctxCompressTarget8mb",
      icon: "wrench",
      categories: ["video", "audio"],
      order: 20,
      onClick: (item, ctx) => {
        latestCtx = ctx;
        runQuickCompress(item, 8, ctx);
      },
    },
    {
      id: "inspector-image-studio",
      label: "Image Studio...",
      labelKey: "ctxOpenImageStudio",
      icon: "image",
      categories: ["image"],
      order: 10,
      onClick: (item, ctx) => {
        latestCtx = ctx;
        ctx.openModal(IMAGE_STUDIO_MODAL_ID, { item, items: [item] });
      },
    },
  ],

  contextActions: [
    {
      id: "cat-media",
      moduleId: PLUGIN_ID,
      labelKey: "ctxMedia",
      label: "Media & Convert",
      accent: true,
      target: "item",
      categories: ["video", "audio", "image"],
      group: "media",
      children: [
        {
          id: "open-ffmpeg-studio",
          moduleId: PLUGIN_ID,
          labelKey: "ctxOpenFfmpegStudio",
          label: "Open FFmpeg Studioâ€¦",
          accent: true,
          categories: ["video", "audio"],
          group: "media",
        },
        {
          id: "open-image-studio",
          moduleId: PLUGIN_ID,
          labelKey: "ctxOpenImageStudio",
          label: "Open Image Studioâ€¦",
          accent: true,
          categories: ["image"],
          group: "media",
        },
        {
          id: "cat-compress",
          moduleId: PLUGIN_ID,
          labelKey: "ctxCompress",
          label: "Compress to Target Size",
          categories: ["video", "audio"],
          group: "media",
          children: [
            {
              id: "compress-8mb",
              moduleId: PLUGIN_ID,
              labelKey: "ctxCompressTarget8mb",
              label: "Compress to 8 MB",
              shortcut: "8mb",
              accent: true,
              group: "media",
            },
            {
              id: "compress-25mb",
              moduleId: PLUGIN_ID,
              labelKey: "ctxCompressTarget25mb",
              label: "Compress to 25 MB",
              shortcut: "25mb",
              group: "media",
            },
            {
              id: "compress-50mb",
              moduleId: PLUGIN_ID,
              labelKey: "ctxCompressTarget50mb",
              label: "Compress to 50 MB",
              shortcut: "50mb",
              group: "media",
            },
          ],
        },
        {
          id: "cat-convert",
          moduleId: PLUGIN_ID,
          labelKey: "ctxConvert",
          label: "Quick Convert",
          categories: ["video", "audio", "image"],
          group: "media",
          children: [
            {
              id: "convert-mp4",
              moduleId: PLUGIN_ID,
              label: "MP4 (H.264)",
              shortcut: ".mp4",
              categories: ["video"],
              group: "media",
            },
            {
              id: "convert-webm",
              moduleId: PLUGIN_ID,
              label: "WebM (VP9)",
              shortcut: ".webm",
              categories: ["video"],
              group: "media",
            },
            {
              id: "convert-mp3",
              moduleId: PLUGIN_ID,
              label: "MP3 Audio",
              shortcut: ".mp3",
              categories: ["video", "audio"],
              group: "media",
            },
            {
              id: "convert-webp",
              moduleId: PLUGIN_ID,
              label: "WebP Image",
              shortcut: ".webp",
              categories: ["image"],
              group: "media",
            },
            {
              id: "convert-jpg",
              moduleId: PLUGIN_ID,
              label: "JPEG Image",
              shortcut: ".jpg",
              categories: ["image"],
              group: "media",
            },
            {
              id: "convert-png",
              moduleId: PLUGIN_ID,
              label: "PNG Lossless",
              shortcut: ".png",
              categories: ["image"],
              group: "media",
            },
          ],
        },
      ],
    },
  ],

  onAction: (action, item, ctx) => {
    latestCtx = ctx;
    if (!item) return;
    const selectedSameCategory =
      ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1
        ? ctx.items.filter(
            (it) =>
              ctx.selectedIds.includes(it.id) && it.category === item.category
          )
        : [item];
    const targets =
      selectedSameCategory.length > 0 ? selectedSameCategory : [item];

    if (action.id === "open-ffmpeg-studio") {
      ctx.openModal(MEDIA_STUDIO_MODAL_ID, {
        item,
        items: targets,
      } satisfies MediaStudioPayload);
    } else if (action.id === "open-image-studio") {
      ctx.openModal(IMAGE_STUDIO_MODAL_ID, {
        item,
        items: targets,
      } satisfies ImageStudioPayload);
    } else if (action.id === "compress-8mb") {
      targets.forEach((t) => runQuickCompress(t, 8, ctx));
    } else if (action.id === "compress-25mb") {
      targets.forEach((t) => runQuickCompress(t, 25, ctx));
    } else if (action.id === "compress-50mb") {
      targets.forEach((t) => runQuickCompress(t, 50, ctx));
    } else if (action.id === "convert-mp4") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}_h264.mp4`,
            mode: "ui",
            format: "mp4_h264",
            crf: 23,
            audioBitrateKbps: 128,
          },
          ctx
        );
      });
    } else if (action.id === "convert-webm") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}.webm`,
            mode: "ui",
            format: "webm_vp9",
            crf: 30,
            audioBitrateKbps: 128,
          },
          ctx
        );
      });
    } else if (action.id === "convert-mp3") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}.mp3`,
            mode: "ui",
            format: "mp3",
            audioBitrateKbps: 192,
          },
          ctx
        );
      });
    } else if (
      action.id === "convert-webp" ||
      action.id === "convert-jpg" ||
      action.id === "convert-png"
    ) {
      const fmt = action.id.replace("convert-", "") as "webp" | "jpg" | "png";
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        const sameExt = t.ext.toLowerCase() === fmt;
        void executeImageJob(
          {
            inputPath: t.path,
            outputFilename: sameExt ? `${stem}_opt.${fmt}` : `${stem}.${fmt}`,
            format: fmt,
            quality: fmt === "png" ? 90 : 84,
            lossless: fmt === "png",
            keepAspect: true,
            stripMetadata: true,
            grayscale: false,
          },
          ctx
        );
      });
    }
  },

  renderModal: (ctx) => {
    latestCtx = ctx;
    if (ctx.activeModal?.id === MEDIA_STUDIO_MODAL_ID) {
      const payload = ctx.activeModal.payload as MediaStudioPayload | undefined;
      if (!payload?.item) return null;
      return (
        <MediaStudioModal
          t={ctx.t}
          item={payload.item}
          items={payload.items}
          initialTargetMb={payload.targetMb}
          onClose={ctx.closeModal}
          onSubmit={(req) => void executeFfmpegJob(req, ctx)}
        />
      );
    }

    if (ctx.activeModal?.id === IMAGE_STUDIO_MODAL_ID) {
      const raw = ctx.activeModal.payload as
        | WorkspaceItem
        | ImageStudioPayload
        | undefined;
      if (!raw) return null;
      const item = "item" in raw ? raw.item : raw;
      const items = "item" in raw ? raw.items : [raw];
      return (
        <ImageStudioModal
          t={ctx.t}
          item={item}
          items={items}
          onClose={ctx.closeModal}
          onSubmit={(req) => void executeImageJob(req, ctx)}
        />
      );
    }

    return null;
  },

  aiTools: [
    {
      name: "run_ffmpeg_preset",
      description:
        "Transcode or compress a video or audio file in the active workspace using FFmpeg.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description: "Workspace-relative path of the input media file.",
          },
          format: {
            type: "string",
            enum: ["mp4_h264", "mp4_h265", "webm_vp9", "mp3", "opus", "wav", "flac", "gif"],
            description: "Output format preset (default mp4_h264).",
          },
          target_mb: {
            type: "number",
            description: "Optional target output file size in megabytes.",
          },
          crf: {
            type: "number",
            description: "Optional CRF quality value (16-36) when not using target_mb.",
          },
          max_height: {
            type: "number",
            description: "Optional maximum video height in pixels (e.g. 1080, 720).",
          },
          output_filename: {
            type: "string",
            description: "Optional sibling output filename.",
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
        const format = String(args.format ?? "mp4_h264");
        const extMap: Record<string, string> = {
          mp4_h264: "mp4",
          mp4_h265: "mp4",
          webm_vp9: "webm",
          mp3: "mp3",
          opus: "opus",
          wav: "wav",
          flac: "flac",
          gif: "gif",
        };
        const ext = extMap[format] ?? "mp4";
        const baseName = relPath.split(/[\\/]/).pop() ?? "media";
        const stem = baseName.replace(/\.[^.]+$/, "");
        const targetMb =
          typeof args.target_mb === "number" && args.target_mb > 0
            ? args.target_mb
            : null;
        const outputFilename =
          typeof args.output_filename === "string" && args.output_filename.trim()
            ? args.output_filename.trim()
            : targetMb
              ? `${stem}_${targetMb}mb.${ext}`
              : `${stem}_out.${ext}`;

        const jobId = await runFfmpegJob({
          inputPath,
          outputFilename,
          mode: "ui",
          format,
          targetMb,
          crf: typeof args.crf === "number" ? args.crf : null,
          maxHeight: typeof args.max_height === "number" ? args.max_height : null,
          audioBitrateKbps: 128,
        });
        return {
          ok: true,
          summary: `Completed FFmpeg transcode -> ${outputFilename} (${jobId})`,
          data: { jobId, outputFilename },
        };
      },
    },
  ],

  docs: {
    summary:
      "FFmpeg/ffprobe-powered Media & Image Studio for transcoding, target-size compression, and format conversion.",
    capabilities: [
      "One-click auto-compress video to target MB (8 MB, 25 MB, 50 MB, or custom)",
      "FFmpeg Media Studio modal for video/audio transcoding, resizing, FPS, and raw CLI args",
      "Batch Image Studio for WebP, JPEG, PNG, and AVIF conversion with Lanczos resize and EXIF stripping",
    ],
    aiContext:
      "FFmpeg Media Studio (aterves.media): video/audio compression, format conversion, and batch image conversion powered by FFmpeg.",
  },
});
