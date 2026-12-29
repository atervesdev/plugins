import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCheck,
  Download,
  ExternalLink,
  FolderOpen,
  Magnet,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  addFeed,
  deleteFeed,
  exportOpml,
  importOpml,
  listFeeds,
  listItems,
  markAllRead,
  refreshAllFeeds,
  refreshFeed,
  sanitizeHtml,
  setItemRead,
  setItemStarred,
  subscribeRssUpdates,
  type RssFeed,
  type RssItem,
} from "./api";

type FilterMode = "all" | "unread" | "starred" | "feed";

function formatShortDate(unixSec: number): string {
  if (!unixSec) return "";
  try {
    return getAtervesSdk().formatting.formatUserDateTime(unixSec * 1000, false);
  } catch {
    return new Date(unixSec * 1000).toLocaleDateString();
  }
}

export function RssPane() {
  const sdk = getAtervesSdk();
  const { Button, Input, Modal, Badge, SectionLabel, SegmentedButton } = sdk.ui;

  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [items, setItems] = useState<RssItem[]>([]);
  const [filterMode, setFilterMode] = useState<FilterMode>("unread");
  const [selectedFeedId, setSelectedFeedId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [adding, setAdding] = useState(false);

  const loadFeeds = useCallback(async () => {
    const list = await listFeeds().catch(() => []);
    setFeeds(list);
  }, []);

  const loadItems = useCallback(async () => {
    const list = await listItems({
      mode: filterMode,
      feedId: selectedFeedId ?? undefined,
    }).catch(() => []);
    setItems(list);
  }, [filterMode, selectedFeedId]);

  useEffect(() => {
    void loadFeeds();
    void loadItems();
  }, [loadFeeds, loadItems]);

  useEffect(() => {
    const unsubUpdate = subscribeRssUpdates(() => {
      void loadFeeds();
      void loadItems();
    });
    const unsubOpen = sdk.events.on("rss:open-item", (payload) => {
      const id = (payload as { itemId?: string } | undefined)?.itemId;
      if (id) {
        setFilterMode("all");
        setSelectedFeedId(null);
        setSelectedItemId(id);
      }
    });
    return () => {
      unsubUpdate();
      unsubOpen();
    };
  }, [loadFeeds, loadItems, sdk.events]);

  const totalUnread = useMemo(
    () => feeds.reduce((sum, f) => sum + f.unreadCount, 0),
    [feeds]
  );

  const groupedFeeds = useMemo(() => {
    const map = new Map<string, RssFeed[]>();
    for (const f of feeds) {
      const key = f.folder.trim() || "Subscriptions";
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [feeds]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.summary.toLowerCase().includes(q) ||
        it.feedTitle.toLowerCase().includes(q) ||
        it.author.toLowerCase().includes(q)
    );
  }, [items, query]);

  const activeItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const activeFeed = useMemo(
    () => feeds.find((f) => f.id === selectedFeedId) ?? null,
    [feeds, selectedFeedId]
  );

  const sanitizedBody = useMemo(() => {
    if (!activeItem) return "";
    return sanitizeHtml(activeItem.contentHtml || activeItem.summary, activeItem.url);
  }, [activeItem]);

  const torrentActive = sdk.runtime.isPluginEnabled("aterves.torrent");

  const handleSelectItem = (item: RssItem) => {
    setSelectedItemId(item.id);
    if (!item.isRead) {
      void setItemRead(item.id, true);
    }
  };

  const handleAddFeed = async () => {
    const raw = newUrl.trim();
    if (!raw || adding) return;
    setAdding(true);
    try {
      const res = await addFeed(raw, newFolder);
      setNewUrl("");
      setNewFolder("");
      setShowAddModal(false);
      setFilterMode("feed");
      setSelectedFeedId(res.feedId);
      sdk.notifications.success("Feed added", {
        source: PLUGIN_ID,
        message: `${res.added} item(s) imported.`,
      });
    } catch (err) {
      sdk.notifications.error("Failed to add feed", err, { source: PLUGIN_ID });
    } finally {
      setAdding(false);
    }
  };

  const handleRefreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await refreshAllFeeds();
      sdk.notifications.info("Feeds refreshed", {
        source: PLUGIN_ID,
        message:
          res.errors > 0
            ? `${res.added} new item(s), ${res.errors} feed error(s).`
            : `${res.added} new item(s).`,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshSingle = async (feed: RssFeed) => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const added = await refreshFeed(feed);
      sdk.notifications.info(feed.title, {
        source: PLUGIN_ID,
        message: `${added} new item(s).`,
      });
    } catch (err) {
      sdk.notifications.error(`Failed to refresh ${feed.title}`, err, {
        source: PLUGIN_ID,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteFeed = async (feed: RssFeed) => {
    await deleteFeed(feed.id);
    if (selectedFeedId === feed.id) {
      setSelectedFeedId(null);
      setFilterMode("unread");
    }
    sdk.notifications.info("Feed removed", {
      source: PLUGIN_ID,
      message: feed.title,
    });
  };

  const handleImportOpml = async () => {
    try {
      const res = await importOpml();
      if (!res) return;
      sdk.notifications.success("OPML imported", {
        source: PLUGIN_ID,
        message: `${res.imported} added, ${res.skipped} already subscribed. Refresh to fetch articles.`,
      });
    } catch (err) {
      sdk.notifications.error("OPML import failed", err, { source: PLUGIN_ID });
    }
  };

  const handleExportOpml = async () => {
    try {
      const ok = await exportOpml();
      if (ok) {
        sdk.notifications.success("OPML exported", { source: PLUGIN_ID });
      }
    } catch (err) {
      sdk.notifications.error("OPML export failed", err, { source: PLUGIN_ID });
    }
  };

  const openExternal = (url: string) => {
    if (!url) return;
    void sdk.shell.openExternal(PLUGIN_ID, url).catch(() => {
      window.open(url, "_blank", "noopener,noreferrer");
    });
  };

  const sendMagnetToTorrent = (magnet: string) => {
    sdk.events.emit("plugin:external-open", {
      kind: "uri",
      scheme: "magnet",
      value: magnet,
    });
  };

  return (
    <div className="flex h-full min-h-0 bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Left: Feeds Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] px-3 py-2.5">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider">
            <Rss className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>RSS</span>
            {totalUnread > 0 && <Badge tone="accent" mono>{totalUnread}</Badge>}
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              title="Refresh all feeds"
              disabled={refreshing}
              onClick={() => void handleRefreshAll()}
            >
              <RefreshCw className={refreshing ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            </Button>
            <Button
              variant="accent"
              size="xs"
              title="Add feed"
              onClick={() => setShowAddModal(true)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1 border-b border-[var(--rule)] p-2">
          <SegmentedButton
            active={filterMode === "unread"}
            size="sm"
            className="w-full justify-between"
            onClick={() => {
              setFilterMode("unread");
              setSelectedFeedId(null);
            }}
          >
            <span>Unread</span>
            <span className="font-mono text-[10px] opacity-75">{totalUnread}</span>
          </SegmentedButton>
          <SegmentedButton
            active={filterMode === "starred"}
            size="sm"
            className="w-full justify-start"
            onClick={() => {
              setFilterMode("starred");
              setSelectedFeedId(null);
            }}
          >
            Starred
          </SegmentedButton>
          <SegmentedButton
            active={filterMode === "all"}
            size="sm"
            className="w-full justify-start"
            onClick={() => {
              setFilterMode("all");
              setSelectedFeedId(null);
            }}
          >
            All Articles
          </SegmentedButton>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          {feeds.length === 0 ? (
            <div className="px-2 py-6 text-center text-xs text-[var(--ink-secondary)]">
              No feeds yet. Click <strong>+</strong> to subscribe or import an OPML file.
            </div>
          ) : (
            groupedFeeds.map(([folder, list]) => (
              <div key={folder} className="space-y-1">
                <div className="flex items-center gap-1 px-2 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-secondary)]">
                  <FolderOpen className="h-3 w-3" />
                  <span className="truncate">{folder}</span>
                </div>
                {list.map((feed) => {
                  const isActive = filterMode === "feed" && selectedFeedId === feed.id;
                  return (
                    <div
                      key={feed.id}
                      className={`group flex items-center justify-between gap-1.5 rounded px-2 py-1.5 text-xs cursor-pointer transition-colors ${
                        isActive
                          ? "bg-[var(--accent)]/15 text-[var(--ink-primary)]"
                          : "hover:bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                      }`}
                      onClick={() => {
                        setFilterMode("feed");
                        setSelectedFeedId(feed.id);
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {feed.lastError && (
                          <span title={feed.lastError} className="inline-flex shrink-0">
                            <AlertCircle className="h-3 w-3 text-amber-400" />
                          </span>
                        )}
                        <span className="truncate">{feed.title || feed.url}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {feed.unreadCount > 0 && (
                          <span className="font-mono text-[10px] text-[var(--accent)]">
                            {feed.unreadCount}
                          </span>
                        )}
                        <button
                          className="hidden p-0.5 text-[var(--ink-secondary)] hover:text-red-400 group-hover:inline-flex"
                          title="Unsubscribe"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteFeed(feed);
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-1 border-t border-[var(--rule)] p-2">
          <Button variant="outline" size="xs" className="flex-1" onClick={() => void handleImportOpml()}>
            <Upload className="mr-1 h-3 w-3" />
            Import OPML
          </Button>
          <Button variant="outline" size="xs" className="flex-1" onClick={() => void handleExportOpml()}>
            <Download className="mr-1 h-3 w-3" />
            Export
          </Button>
        </div>
      </aside>

      {/* Middle: Article List */}
      <section className="flex w-80 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--bg-canvas)]">
        <div className="flex items-center gap-2 border-b border-[var(--rule)] px-3 py-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-secondary)]" />
            <Input
              size="xs"
              placeholder="Filter articles..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-7"
            />
          </div>
          {activeFeed && (
            <Button
              variant="ghost"
              size="xs"
              title="Refresh this feed"
              disabled={refreshing}
              onClick={() => void handleRefreshSingle(activeFeed)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="xs"
            title="Mark all read"
            onClick={() => void markAllRead(filterMode === "feed" ? selectedFeedId ?? undefined : undefined)}
          >
            <CheckCheck className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--rule)]">
          {filteredItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[var(--ink-secondary)]">
              No articles match this view.
            </div>
          ) : (
            filteredItems.map((item) => {
              const isSelected = selectedItemId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? "bg-[var(--accent)]/12"
                      : "hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      {!item.isRead && (
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                      )}
                      <span
                        className={`text-xs leading-snug line-clamp-2 ${
                          item.isRead ? "text-[var(--ink-secondary)]" : "font-semibold text-[var(--ink-primary)]"
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    {item.isStarred && (
                      <Star className="mt-0.5 h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--ink-secondary)]">
                    <span className="truncate">{item.feedTitle}</span>
                    <span className="shrink-0">{formatShortDate(item.publishedAt)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right: Reader Pane */}
      <main className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]">
        {!activeItem ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-xs text-[var(--ink-secondary)]">
            <Rss className="h-8 w-8 opacity-30" />
            <span>Select an article to read</span>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-5 py-3">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent)]">
                  {activeItem.feedTitle}
                  {activeItem.author ? ` · ${activeItem.author}` : ""}
                  {activeItem.publishedAt ? ` · ${formatShortDate(activeItem.publishedAt)}` : ""}
                </div>
                <h1 className="mt-0.5 text-base font-semibold leading-snug text-[var(--ink-primary)]">
                  {activeItem.title}
                </h1>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  variant={activeItem.isStarred ? "accent" : "outline"}
                  size="xs"
                  onClick={() => void setItemStarred(activeItem.id, !activeItem.isStarred)}
                >
                  <Star className={`mr-1 h-3 w-3 ${activeItem.isStarred ? "fill-current" : ""}`} />
                  {activeItem.isStarred ? "Starred" : "Star"}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void setItemRead(activeItem.id, !activeItem.isRead)}
                >
                  {activeItem.isRead ? "Mark Unread" : "Mark Read"}
                </Button>
                {activeItem.magnetUrl && torrentActive && (
                  <Button
                    variant="accent"
                    size="xs"
                    onClick={() => sendMagnetToTorrent(activeItem.magnetUrl)}
                  >
                    <Magnet className="mr-1 h-3 w-3" />
                    Send to Torrent
                  </Button>
                )}
                {activeItem.url && !activeItem.url.toLowerCase().startsWith("magnet:") && (
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => openExternal(activeItem.url)}
                  >
                    <ExternalLink className="mr-1 h-3 w-3" />
                    Open
                  </Button>
                )}
              </div>
            </header>

            <article className="flex-1 overflow-y-auto px-6 py-5">
              <div
                className="aterves-rss-body mx-auto max-w-3xl text-sm leading-relaxed text-[var(--ink-primary)]"
                dangerouslySetInnerHTML={{ __html: sanitizedBody || "<p>No content available.</p>" }}
              />
            </article>
          </>
        )}
      </main>

      {showAddModal && (
        <Modal
          title="Add RSS Feed"
          subtitle="Paste an RSS 2.0, Atom, JSON Feed URL, or website homepage for auto-discovery."
          size="sm"
          onClose={() => setShowAddModal(false)}
        >
          <div className="space-y-3">
            <div>
              <SectionLabel>Feed or Site URL</SectionLabel>
              <Input
                placeholder="https://example.com/feed.xml"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAddFeed();
                }}
                autoFocus
                className="mt-1 w-full"
              />
            </div>
            <div>
              <SectionLabel>Folder (Optional)</SectionLabel>
              <Input
                placeholder="Tech, News, Blogs..."
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                className="mt-1 w-full"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button
                variant="accent"
                size="sm"
                disabled={!newUrl.trim() || adding}
                onClick={() => void handleAddFeed()}
              >
                {adding ? "Fetching..." : "Subscribe"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
