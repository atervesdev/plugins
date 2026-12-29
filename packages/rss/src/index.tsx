import { useEffect, useState } from "react";
import { Rss } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  getTotalUnreadCount,
  searchRssItems,
  subscribeRssUpdates,
} from "./api";
import { RssPane } from "./RssPane";

const sdk = getAtervesSdk();

function RssStatusBadge({ onOpen }: { onOpen: () => void }) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const load = () => {
      void getTotalUnreadCount()
        .then(setUnread)
        .catch(() => setUnread(0));
    };
    load();
    const unsub = subscribeRssUpdates(load);
    return () => unsub();
  }, []);

  if (unread <= 0) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--accent)]"
      title={`${unread} unread RSS item(s)`}
    >
      <Rss className="h-3 w-3 text-[var(--accent)]" />
      <span>{unread}</span>
    </button>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.RSS",
  apiVersion: 1,
  name: "RSS Reader",
  jpName: "RSSリーダー",
  version: "1.0.0",
  author: "Aterves",
  category: "studio",
  order: 76,
  enabled: true,

  tab: {
    title: "RSS",
    jpTitle: "RSSリーダー",
    icon: "rss",
    singleton: true,
  },

  sidebar: {
    section: "tools",
    label: "RSS Reader",
    jpLabel: "RSSリーダー",
    icon: "rss",
    order: 76,
  },

  renderPane: () => <RssPane />,

  statusBarItems: [
    {
      id: "rss-unread",
      align: "right",
      order: 60,
      render: (ctx) => <RssStatusBadge onOpen={() => ctx.openPluginTab(PLUGIN_ID)} />,
    },
  ],

  paletteCommands: (ctx) => [
    {
      id: "open",
      label: "Open RSS Reader",
      keywords: ["rss", "atom", "feed", "news", "blog", "opml"],
      badge: "RSS",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],

  searchProvider: (query) => searchRssItems(query),

  docs: {
    summary:
      "Read-only RSS 2.0, Atom, and JSON Feed reader with auto-discovery, folder grouping, OPML import/export, unread/star filters, and sanitized reading view.",
    capabilities: [
      "Subscribe to RSS 2.0, Atom, or JSON Feed URLs (auto-discovers feeds from website homepages)",
      "Group feeds into folders with unread counts, star favorites, and mark read/unread",
      "Import and export subscriptions via OPML 2.0",
      "Render sanitized HTML reading view and open original articles in browser",
      "One-click magnet handoff to aterves.torrent when active",
    ],
    aiContext:
      "RSS Reader (aterves.rss): read-only RSS/Atom/JSON Feed subscriber with folder organization, OPML import/export, unread/starred filters, and sanitized HTML reading view.",
  },
});
