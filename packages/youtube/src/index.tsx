import { getAtervesSdk, type ModuleRuntimeContext } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  addEmbeddedYoutube,
  downloadYoutubeVideo,
  searchEmbeddedYoutube,
} from "./api";
import { EmbeddedYoutubePane } from "./EmbeddedYoutubePane";

const sdk = getAtervesSdk();

let latestCtx: ModuleRuntimeContext | null = null;
let unsubEmbed: (() => void) | null = null;
let unsubDownload: (() => void) | null = null;

function bindEvents() {
  if (!unsubEmbed) {
    unsubEmbed = sdk.events.on("youtube:embed", (payload) => {
      const p = payload as
        | { workspaceId?: string; videoId?: string; url?: string; title?: string }
        | undefined;
      const wsId = p?.workspaceId || latestCtx?.activeWorkspaceId;
      if (!wsId || !p?.videoId || !p?.url) return;
      void addEmbeddedYoutube(wsId, p.videoId, p.url, p.title ?? "")
        .then((created) => {
          sdk.notifications.success(`Embedded "${created.title}"`, {
            category: "media",
            source: "YouTube",
            workspaceId: wsId,
          });
          latestCtx?.openPluginTab(PLUGIN_ID);
        })
        .catch((err) => {
          sdk.notifications.error("Failed to embed YouTube video", err, {
            category: "media",
            source: "YouTube",
            workspaceId: wsId,
          });
        });
    });
  }

  if (!unsubDownload) {
    unsubDownload = sdk.events.on("youtube:download", (payload) => {
      const p = payload as
        | {
            workspaceId?: string;
            relDir?: string;
            url?: string;
            format?: "mp4" | "mp3";
          }
        | undefined;
      const wsId = p?.workspaceId || latestCtx?.activeWorkspaceId;
      if (!wsId || !p?.url) return;
      const fmt = p.format === "mp3" ? "mp3" : "mp4";
      void downloadYoutubeVideo(
        wsId,
        p.relDir ?? latestCtx?.activeRelDir ?? "",
        p.url,
        fmt
      )
        .then(() => {
          void latestCtx?.refreshWorkspace();
        })
        .catch((err) => {
          sdk.notifications.error(
            `YouTube ${fmt.toUpperCase()} download failed`,
            err,
            {
              category: "media",
              source: "YouTube",
              workspaceId: wsId,
            }
          );
        });
    });
  }
}

bindEvents();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.YOUTUBE",
  apiVersion: 1,
  name: "YouTube Embeds",
  jpName: "YouTube åŸ‹è¾¼",
  version: "1.0.0",
  author: "Aterves",
  category: "studio",
  order: 45,
  enabled: true,

  tab: {
    title: "YouTube",
    jpTitle: "YouTube åŸ‹è¾¼",
    icon: "play-square",
    singleton: true,
  },

  sidebar: {
    section: "tools",
    label: "YouTube",
    jpLabel: "YouTube åŸ‹è¾¼",
    icon: "play-square",
    order: 45,
  },

  onActivate: (ctx) => {
    if (ctx) latestCtx = ctx;
    bindEvents();
  },

  onDeactivate: () => {
    unsubEmbed?.();
    unsubEmbed = null;
    unsubDownload?.();
    unsubDownload = null;
    latestCtx = null;
  },

  renderPane: ({ ctx }) => {
    latestCtx = ctx;
    return <EmbeddedYoutubePane ctx={ctx} />;
  },

  paletteCommands: (ctx) => {
    latestCtx = ctx;
    return [
      {
        id: "open",
        label: "Open YouTube Embeds & Playlists",
        keywords: ["youtube", "video", "embed", "yt-dlp", "download", "playlist", "æ˜ "],
        badge: "YT",
        run: () => ctx.openPluginTab(PLUGIN_ID),
      },
    ];
  },

  searchProvider: (query, opts) => searchEmbeddedYoutube(query, opts),

  docs: {
    summary:
      "Embed YouTube videos per workspace, organize into drag-and-drop playlist folders, take inline notes, and download MP4 or MP3 directly via yt-dlp.",
    capabilities: [
      "Embed YouTube watch, Shorts, live, and youtu.be URLs with automatic oEmbed title lookup",
      "Group videos into drag-and-drop playlist folders with grid, list, and detail views",
      "Download MP4 videos or MP3 audio tracks directly into the active workspace using yt-dlp",
      "Receives YouTube links directly from Smart Clipboard (Ctrl+V)",
    ],
    aiContext:
      "YouTube Embeds (aterves.youtube): embed YouTube reference videos per workspace, organize into playlist folders, annotate notes, and download MP4/MP3 via yt-dlp.",
  },
});
