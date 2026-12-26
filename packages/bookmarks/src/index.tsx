import { getAtervesSdk } from "@aterves/plugin-sdk";
import { PLUGIN_ID, searchBookmarks } from "./api";
import { BookmarksPane } from "./BookmarksPane";

const sdk = getAtervesSdk();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.BOOKMARKS",
  apiVersion: 1,
  name: "Reference Bookmarks",
  jpName: "æ žãƒ»ã‚¯ãƒªãƒƒãƒ—",
  version: "1.0.0",
  author: "Aterves",
  category: "studio",
  order: 75,
  enabled: true,

  tab: {
    title: "Bookmarks",
    jpTitle: "æ žãƒ»ã‚¯ãƒªãƒƒãƒ—",
    icon: "bookmark",
    singleton: true,
  },

  sidebar: {
    section: "tools",
    label: "Bookmarks",
    jpLabel: "æ žãƒ»ã‚¯ãƒªãƒƒãƒ—",
    icon: "bookmark",
    order: 75,
  },

  renderPane: ({ ctx }) => (
    <BookmarksPane
      workspaceId={ctx.activeWorkspaceId}
      workspaceName={ctx.activeWorkspace?.name ?? ""}
      onRefreshWorkspace={ctx.refreshWorkspace}
    />
  ),

  paletteCommands: (ctx) => [
    {
      id: "open",
      label: "Open Reference Bookmarks & Clippings",
      keywords: ["bookmarks", "clip", "web", "links", "references", "markdown", "æ ž"],
      badge: "CLIP",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],

  searchProvider: (query, opts) => searchBookmarks(query, opts),

  docs: {
    summary:
      "Web reference bookmark manager with OpenGraph metadata fetching, Markdown snapshots, tagging, notes, and workspace .md export.",
    capabilities: [
      "Clip any HTTP/HTTPS URL with automatic OpenGraph title, description, site name, and category",
      "Capture offline Markdown reading snapshots directly from web pages",
      "Tag, pin, search, and annotate bookmarks per workspace or across all workspaces",
      "Export bookmarks with YAML frontmatter and Studio Notes as .md files into the active workspace",
    ],
    aiContext:
      "Reference Bookmarks (aterves.bookmarks): clip web articles, repos, docs, and design references with OpenGraph metadata, Markdown reading snapshots, notes, and one-click workspace .md export.",
  },
});
