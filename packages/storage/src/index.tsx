import { getAtervesSdk } from "@aterves/plugin-sdk";
import { PLUGIN_ID } from "./api";
import { StoragePane } from "./StoragePane";

const sdk = getAtervesSdk();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.STORAGE",
  apiVersion: 1,
  name: "Storage & Duplicates",
  jpName: "å®¹é‡è§£æžãƒ»é‡è¤‡æ¤œå‡º",
  version: "1.0.0",
  author: "Aterves",
  category: "workspace",
  order: 65,
  enabled: true,

  tab: {
    title: "Storage",
    jpTitle: "å®¹é‡è§£æž",
    icon: "hard-drive",
    singleton: true,
  },

  sidebar: {
    section: "tools",
    label: "Storage",
    jpLabel: "å®¹é‡è§£æž",
    icon: "hard-drive",
    order: 65,
  },

  renderPane: ({ ctx }) => (
    <StoragePane
      workspaceId={ctx.activeWorkspaceId}
      workspaceName={ctx.activeWorkspace?.name ?? ""}
      onOpenRelPath={ctx.openWorkspaceRelPath}
      onNavigateDir={ctx.navigateToDir}
      onRefreshWorkspace={ctx.refreshWorkspace}
    />
  ),

  paletteCommands: (ctx) => [
    {
      id: "open",
      label: "Analyze Workspace Storage & Find Duplicates",
      keywords: [
        "storage",
        "disk",
        "size",
        "duplicates",
        "sha256",
        "cleanup",
        "space",
        "å®¹é‡",
      ],
      badge: "DISK",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],

  docs: {
    summary:
      "Workspace disk usage breakdown, category stats, largest file finder, and exact SHA-256 duplicate detector with one-click Ashtray cleanup.",
    capabilities: [
      "Folder-by-folder proportional disk usage breakdown with one-click folder navigation",
      "File category size & count breakdown and top 60 largest workspace files",
      "Three-pass exact SHA-256 duplicate detection (size bucket -> 8 KiB prefix hash -> full hash)",
      "Safe cleanup that keeps the shortest path and sends extra copies to Ashtray",
    ],
    aiContext:
      "Storage & Duplicates (aterves.storage): analyze workspace folder sizes, category breakdown, largest files, and detect exact SHA-256 duplicate files to reclaim space safely via Ashtray.",
  },
});
