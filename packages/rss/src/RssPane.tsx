import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

function isImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/.test(pathname);
  } catch {
    return false;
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
  const [selectedItem, setSelectedItem] = useState<RssItem | null>(null);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  // Keep articles read during the current Unread view visible until view switch/refresh.
  const pinnedReadItemsRef = useRef<Map<string, RssItem>>(new Map());
  const filterModeRef = useRef<FilterMode>(filterMode);
  filterModeRef.current = filterMode;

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
    if (filterMode === "unread" && pinnedReadItemsRef.current.size > 0) {
      const present = new Set(list.map((i) => i.id));
      const merged = [...list];
      for (const pinned of pinnedReadItemsRef.current.values()) {
        if (!present.has(pinned.id)) {
          merged.push(pinned);
        }
      }
      merged.sort((a, b) => b.publishedAt - a.publishedAt || b.createdAt - a.createdAt);
      setItems(merged);
    } else {
      setItems(list);
    }
  }, [filterMode, selectedFeedId]);

  useEffect(() => {
    pinnedReadItemsRef.current.clear();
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

  useEffect(() => {
    if (!selectedItemId) return;
    const match = items.find((i) => i.id === selectedItemId);
    if (match) {
      setSelectedItem(match);
    }
  }, [items, selectedItemId]);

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

  const activeItem = useMemo(() => {
    if (!selectedItemId) return null;
    if (selectedItem && selectedItem.id === selectedItemId) return selectedItem;
    return items.find((i) => i.id === selectedItemId) ?? null;
  }, [items, selectedItem, selectedItemId]);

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
    const updated: RssItem = item.isRead ? item : { ...item, isRead: true };
    setSelectedItemId(item.id);
    setSelectedItem(updated);
    if (!item.isRead) {
      if (filterModeRef.current === "unread") {
        pinnedReadItemsRef.current.set(item.id, updated);
      }
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      void setItemRead(item.id, true);
    }
  };

  const handleToggleItemRead = (item: RssItem) => {
    const nextRead = !item.isRead;
    const updated: RssItem = { ...item, isRead: nextRead };
    setSelectedItem(updated);
    if (filterModeRef.current === "unread") {
      if (nextRead) {
        pinnedReadItemsRef.current.set(item.id, updated);
      } else {
        pinnedReadItemsRef.current.delete(item.id);
      }
    }
    setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
    void setItemRead(item.id, nextRead);
  };

  const handleToggleItemStar = (item: RssItem) => {
    const nextStarred = !item.isStarred;
    const updated: RssItem = { ...item, isStarred: nextStarred };
    setSelectedItem(updated);
    if (pinnedReadItemsRef.current.has(item.id)) {
      pinnedReadItemsRef.current.set(item.id, updated);
    }
    setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
    void setItemStarred(item.id, nextStarred);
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
    pinnedReadItemsRef.current.clear();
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
                          type="button"
                          className="hidden border-0 bg-transparent p-0.5 text-[var(--ink-secondary)] hover:text-red-400 group-hover:inline-flex"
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

        <div className="flex items-center gap-1.5 border-t border-[var(--rule)] p-2">
          <Button
            variant="outline"
            size="xs"
            title="Import OPML subscriptions"
            className="flex-1 justify-center whitespace-nowrap"
            onClick={() => void handleImportOpml()}
          >
            <Upload className="mr-1 h-3 w-3 shrink-0" />
            Import
          </Button>
          <Button
            variant="outline"
            size="xs"
            title="Export OPML subscriptions"
            className="flex-1 justify-center whitespace-nowrap"
            onClick={() => void handleExportOpml()}
          >
            <Download className="mr-1 h-3 w-3 shrink-0" />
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

        <div className="flex-1 overflow-y-auto">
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
                  className={`flex w-full flex-col gap-1 border-0 border-b border-solid border-[var(--rule)] bg-transparent px-3 py-2.5 text-left transition-colors ${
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
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-xs text-[var(--ink-secondary)]">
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
                {activeItem.meta.categories.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {activeItem.meta.categories.map((cat) => (
                      <Badge key={cat} tone="neutral" mono>
                        {cat}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  variant={activeItem.isStarred ? "accent" : "outline"}
                  size="xs"
                  onClick={() => handleToggleItemStar(activeItem)}
                >
                  <Star className={`mr-1 h-3 w-3 ${activeItem.isStarred ? "fill-current" : ""}`} />
                  {activeItem.isStarred ? "Starred" : "Star"}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => handleToggleItemRead(activeItem)}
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
              <div className="mx-auto max-w-3xl space-y-4">
                {activeItem.meta.fields.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 rounded border border-[var(--rule)] bg-[var(--bg-surface)] px-4 py-3 sm:grid-cols-3">
                    {activeItem.meta.fields.map((field) => (
                      <div key={field.key} className="min-w-0">
                        <dt className="truncate font-mono text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]" title={field.key}>
                          {field.label}
                        </dt>
                        <dd className="mt-0.5 break-words font-mono text-xs text-[var(--ink-primary)]">
                          {field.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {activeItem.enclosureUrl && isImageUrl(activeItem.enclosureUrl) && !sanitizedBody.includes(activeItem.enclosureUrl) && (
                  <img
                    src={activeItem.enclosureUrl}
                    alt={activeItem.title}
                    className="max-h-96 rounded border border-[var(--rule)] object-contain"
                  />
                )}
                {sanitizedBody ? (
                  <div
                    className="aterves-rss-body text-sm leading-relaxed text-[var(--ink-primary)]"
                    dangerouslySetInnerHTML={{ __html: sanitizedBody }}
                  />
                ) : (
                  <div className="flex flex-col items-start gap-3 rounded border border-[var(--rule)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--ink-secondary)]">
                    <p>This feed entry did not include article body text.</p>
                    {activeItem.magnetUrl && torrentActive ? (
                      <Button
                        variant="accent"
                        size="xs"
                        onClick={() => sendMagnetToTorrent(activeItem.magnetUrl)}
                      >
                        <Magnet className="mr-1 h-3 w-3" />
                        Send to Torrent
                      </Button>
                    ) : activeItem.url && !activeItem.url.toLowerCase().startsWith("magnet:") ? (
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => openExternal(activeItem.url)}
                      >
                        <ExternalLink className="mr-1 h-3 w-3" />
                        Open original article
                      </Button>
                    ) : null}
                  </div>
                )}
                {activeItem.enclosureUrl && !isImageUrl(activeItem.enclosureUrl) && !activeItem.enclosureUrl.toLowerCase().startsWith("magnet:") && (
                  <div className="border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-secondary)]">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openExternal(activeItem.enclosureUrl)}
                    >
                      <ExternalLink className="mr-1 h-3 w-3" />
                      Open attachment
                    </Button>
                  </div>
                )}
              </div>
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
