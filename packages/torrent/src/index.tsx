import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  addMagnetTorrent,
  addTorrentFile,
  listTorrents,
  stopSidecar,
  subscribeTorrentUpdates,
} from "./api";
import { TorrentPane } from "./TorrentPane";
import { TorrentSettingsSection } from "./TorrentSettings";

const sdk = getAtervesSdk();

function TorrentStatusBadge({ onOpen }: { onOpen: () => void }) {
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    const load = () => {
      void listTorrents()
        .then((list) =>
          setActiveCount(
            list.filter((t) => t.status === "downloading" || t.status === "checking").length
          )
        )
        .catch(() => setActiveCount(0));
    };
    load();
    return subscribeTorrentUpdates(load);
  }, []);

  if (activeCount <= 0) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--accent)]"
      title={`${activeCount} active torrent(s)`}
    >
      <Download className="h-3 w-3 text-[var(--accent)]" />
      <span>{activeCount}</span>
    </button>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.TORRENT",
  apiVersion: 1,
  name: "Torrent Manager",
  jpName: "トレント管理",
  version: "1.0.0",
  author: "Aterves",
  category: "studio",
  order: 77,
  enabled: true,

  protocolHandlers: ["magnet"],
  fileHandlers: [".torrent"],

  tab: {
    title: "Torrent",
    jpTitle: "トレント管理",
    icon: "download",
    singleton: true,
  },

  sidebar: {
    section: "tools",
    label: "Torrent",
    jpLabel: "トレント管理",
    icon: "download",
    order: 77,
  },

  renderPane: () => <TorrentPane />,

  settingsSections: [
    {
      id: "torrent-settings",
      page: "tools",
      tabLabel: "Torrent",
      tabJpLabel: "トレント",
      keywords: ["torrent", "magnet", "seeding", "download", "plugins"],
      order: 77,
      render: () => <TorrentSettingsSection />,
    },
  ],

  statusBarItems: [
    {
      id: "torrent-active",
      align: "right",
      order: 62,
      render: (ctx) => <TorrentStatusBadge onOpen={() => ctx.openPluginTab(PLUGIN_ID)} />,
    },
  ],

  paletteCommands: (ctx) => [
    {
      id: "open",
      label: "Open Torrent Manager",
      keywords: ["torrent", "magnet", "download", "seed"],
      badge: "P2P",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],

  onExternalOpen: async (payload, ctx) => {
    try {
      if (payload.kind === "uri" && payload.scheme === "magnet") {
        await addMagnetTorrent(payload.value);
        ctx.notify({
          level: "success",
          source: PLUGIN_ID,
          title: "Magnet link added to Torrent",
        });
      } else if (payload.kind === "file" && payload.ext === ".torrent") {
        await addTorrentFile(payload.path);
        ctx.notify({
          level: "success",
          source: PLUGIN_ID,
          title: "Torrent file added",
        });
      }
    } catch (err) {
      ctx.notify({
        level: "error",
        source: PLUGIN_ID,
        title: "Failed to add torrent",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  },

  onDeactivate: async () => {
    await stopSidecar();
  },

  docs: {
    summary:
      "Self-contained torrent & magnet manager with bundled sidecar engine, category folder grouping under Plugins/Torrent, seeding/rematching, and OS magnet:/.torrent routing.",
    capabilities: [
      "Add magnet links or .torrent files directly or via Windows OS associations",
      "Organize downloads into category subfolders under <AtervesRoot>/Plugins/Torrent or a custom drive",
      "Relink & rematch existing folders for in-place seeding",
      "Runs a bundled sidecar inside the plugin package (zero core bloat, zero user setup)",
    ],
    aiContext:
      "Torrent Manager (aterves.torrent): manages magnet links and .torrent downloads using a plugin-bundled sidecar, storing files in <AtervesRoot>/Plugins/Torrent/ or a user-chosen folder.",
  },
});
