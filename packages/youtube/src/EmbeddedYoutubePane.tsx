import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Film,
  Folder,
  FolderPlus,
  Pencil,
  PlaySquare,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { getAtervesSdk, type ModuleRuntimeContext } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  addEmbeddedYoutube,
  downloadYoutubeVideo,
  extractYoutubeVideoId,
  listEmbeddedYoutube,
  removeEmbeddedYoutube,
  subscribeYoutubeData,
  updateEmbeddedYoutube,
  type EmbeddedYoutubeItem,
} from "./api";
import { useYoutubePlaylists } from "./useYoutubePlaylists";
import { YoutubeEmbedCard } from "./YoutubeEmbedCard";
import {
  FILTER_OPTIONS,
  SORT_OPTIONS,
  VIEW_OPTIONS,
  getGridClass,
  type YoutubeFilter,
  type YoutubeSortBy,
  type YoutubeViewMode,
} from "./youtubeViewConfig";

export function EmbeddedYoutubePane({ ctx }: { ctx: ModuleRuntimeContext }) {
  const sdk = getAtervesSdk();
  const { Dropdown } = sdk.ui;
  const { ZineKanjiStamp } = sdk.components;

  const workspaceId = ctx.activeWorkspaceId;
  const relDir = ctx.activeRelDir;
  const t = ctx.t;

  const [items, setItems] = useState<EmbeddedYoutubeItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<YoutubeFilter>("all");
  const [sortBy, setSortBy] = useState<YoutubeSortBy>("modified");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [viewMode, setViewMode] = useState<YoutubeViewMode>("medium");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [showAddBar, setShowAddBar] = useState(false);

  const reloadItems = useCallback(async () => {
    if (!workspaceId) {
      setItems([]);
      return;
    }
    const list = await listEmbeddedYoutube(workspaceId).catch(() => []);
    setItems(list);
  }, [workspaceId]);

  useEffect(() => {
    void reloadItems();
    return subscribeYoutubeData(() => {
      void reloadItems();
    });
  }, [reloadItems]);

  const handleAdd = useCallback(
    async (videoId: string, url: string, title: string) => {
      if (!workspaceId) return undefined;
      try {
        const created = await addEmbeddedYoutube(workspaceId, videoId, url, title);
        sdk.notifications.success(`Embedded "${created.title}"`, {
          category: "media",
          source: "YouTube",
          workspaceId,
        });
        return created;
      } catch (err) {
        sdk.notifications.error("Failed to embed YouTube video", err, {
          category: "media",
          source: "YouTube",
          workspaceId,
        });
        return undefined;
      }
    },
    [sdk, workspaceId]
  );

  const pl = useYoutubePlaylists({
    items,
    onDuplicateItem: handleAdd,
  });

  const handleUpdate = useCallback((id: string, title: string, note: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, title, note } : it))
    );
    void updateEmbeddedYoutube(id, title, note).catch(console.error);
  }, []);

  const handleRemove = useCallback(
    (id: string) => {
      const removed = items.find((it) => it.id === id);
      setItems((prev) => prev.filter((it) => it.id !== id));
      void removeEmbeddedYoutube(id)
        .then(() => {
          if (removed) {
            sdk.notifications.info(`Removed "${removed.title}"`, {
              category: "media",
              source: "YouTube",
              workspaceId,
              actions: [
                {
                  label: "Undo",
                  accent: true,
                  run: () => {
                    void addEmbeddedYoutube(
                      removed.workspaceId,
                      removed.videoId,
                      removed.url,
                      removed.title,
                      removed.note
                    );
                  },
                },
              ],
            });
          }
        })
        .catch(console.error);
    },
    [items, sdk, workspaceId]
  );

  const handleDownload = useCallback(
    (url: string, format: "mp4" | "mp3") => {
      if (!workspaceId) return;
      void downloadYoutubeVideo(workspaceId, relDir, url, format)
        .then(() => {
          void ctx.refreshWorkspace();
        })
        .catch((err) => {
          sdk.notifications.error(`YouTube ${format.toUpperCase()} download failed`, err, {
            category: "media",
            source: "YouTube",
            workspaceId,
          });
        });
    },
    [ctx, relDir, sdk, workspaceId]
  );

  const handleOpenExternal = useCallback(
    (url: string) => {
      void sdk.shell.openExternal(PLUGIN_ID, url).catch(() => {
        window.open(url, "_blank", "noopener,noreferrer");
      });
    },
    [sdk]
  );

  const visiblePlaylists = useMemo(() => {
    if (pl.activePlaylist || categoryFilter === "video") return [];
    const copy = [...pl.playlists];
    copy.sort((a, b) => {
      const cmp =
        sortBy === "size"
          ? a.itemIds.length - b.itemIds.length
          : a.name.localeCompare(b.name);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [pl.activePlaylist, pl.playlists, categoryFilter, sortBy, sortDir]);

  const visibleItems = useMemo(() => {
    if (!pl.activePlaylist && categoryFilter === "folder") return [];
    const playlistItemIds = new Set(pl.playlists.flatMap((p) => p.itemIds));
    const base = pl.activePlaylist
      ? items.filter((item) => pl.activePlaylistObj?.itemIds.includes(item.id))
      : items.filter((item) => !playlistItemIds.has(item.id));
    const copy = [...base];
    copy.sort((a, b) => {
      const cmp =
        sortBy === "modified"
          ? a.createdAt - b.createdAt
          : a.title.localeCompare(b.title);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [pl.activePlaylist, pl.activePlaylistObj, pl.playlists, categoryFilter, items, sortBy, sortDir]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const vid = extractYoutubeVideoId(quickUrl);
    if (!vid) return;
    void handleAdd(vid, quickUrl.trim(), quickTitle.trim());
    setQuickUrl("");
    setQuickTitle("");
    setShowAddBar(false);
  };

  const quickVid = extractYoutubeVideoId(quickUrl);
  const totalVisibleCount = visiblePlaylists.length + visibleItems.length;
  const isListOrDetails = viewMode === "list" || viewMode === "details";

  return (
    <main
      className="flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar */}
      <div
        className="h-[46px] shrink-0 px-6 border-b flex items-center justify-between gap-4"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {pl.activePlaylistObj && (
            <button
              type="button"
              onClick={() => pl.setActivePlaylist("")}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
              style={{ color: "var(--ink-secondary)" }}
              title="Back to YouTube root"
            >
              <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => pl.setActivePlaylist("")}
            className="aterves-title text-[12px] hover:underline cursor-pointer truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.youtubeTitle || "YouTube Embeds"}
          </button>
          {pl.activePlaylistObj && (
            <>
              <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                /
              </span>
              <span
                className="text-[12px] font-light truncate"
                style={{ color: "var(--ink-secondary)" }}
              >
                {pl.activePlaylistObj.name}
              </span>
            </>
          )}
          {ctx.bilingual && <ZineKanjiStamp kanji="映" label="YouTube 埋込" />}
          <span
            className="font-mono-tech text-[10px] ml-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {String(totalVisibleCount).padStart(2, "0")}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAddBar((v) => !v)}
          className="aterves-btn aterves-btn-outline h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
        >
          <Plus className="w-3 h-3 stroke-[1.4]" />
          <span>{t.youtubeAddUrl || "Embed URL"}</span>
        </button>
      </div>

      {/* Filter / Sort / View Toolbar */}
      <div
        className="h-9 shrink-0 px-6 border-b flex items-center justify-between gap-2 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1.5">
          <Dropdown
            value={categoryFilter}
            options={FILTER_OPTIONS}
            onChange={setCategoryFilter}
            prefix="Show"
            size="xs"
            variant="toolbar"
          />
          <Dropdown
            value={sortBy}
            options={SORT_OPTIONS}
            onChange={setSortBy}
            prefix="Sort"
            size="xs"
            variant="toolbar"
          />
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title={sortDir === "asc" ? "Ascending" : "Descending"}
          >
            {sortDir === "asc" ? (
              <ArrowUp className="w-3 h-3" />
            ) : (
              <ArrowDown className="w-3 h-3" />
            )}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="font-mono-tech text-[10px]"
            style={{ color: "var(--ink-faint)" }}
          >
            {totalVisibleCount} / {pl.playlists.length + items.length}
          </span>
          <Dropdown
            value={viewMode}
            options={VIEW_OPTIONS}
            onChange={setViewMode}
            prefix="View"
            size="xs"
            variant="toolbar"
            align="right"
          />
        </div>
      </div>

      {/* Inline Quick-Add Bar */}
      {showAddBar && (
        <form
          onSubmit={handleQuickAdd}
          className="px-6 py-3 border-b flex flex-wrap items-center gap-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="flex-1 min-w-[220px] h-8 px-3 rounded-[2px] border bg-transparent text-[12px] font-light outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
            autoFocus
          />
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={t.youtubeTitlePlaceholder || "Optional title (auto-fetched)"}
            className="w-[200px] h-8 px-3 rounded-[2px] border bg-transparent text-[12px] font-light outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="submit"
            disabled={!quickVid}
            className="aterves-btn aterves-btn-primary h-8 px-3.5 text-[11.5px] font-normal cursor-pointer disabled:opacity-35 disabled:cursor-default"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            {t.youtubeEmbedAction || "Embed"}
          </button>
        </form>
      )}

      {/* Playlist Creation & Drag Hint Bar */}
      <div
        className="px-6 py-2 border-b flex flex-wrap items-center gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <input
          className="h-7 px-2 border rounded-[2px] bg-[var(--bg-elevated)] text-xs outline-none"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
          placeholder="New playlist folder..."
          value={pl.playlistName}
          onChange={(e) => pl.setPlaylistName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && pl.playlistName.trim()) {
              pl.createPlaylist(pl.playlistName);
            }
          }}
        />
        <button
          type="button"
          className="h-7 px-2.5 border rounded-[2px] text-xs flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
          onClick={() => pl.createPlaylist(pl.playlistName)}
        >
          <FolderPlus className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>New Playlist</span>
        </button>
        <span className="text-[10.5px] opacity-60 ml-auto">
          Drag a video onto a playlist folder or another video to group into a playlist (hold Ctrl/Alt to copy).
        </span>
      </div>

      {/* Body */}
      {items.length === 0 && pl.playlists.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center space-y-2">
          <PlaySquare
            className="w-8 h-8 stroke-[1.1] opacity-40"
            style={{ color: "var(--ink-muted)" }}
          />
          <div
            className="text-[13px] font-light"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.youtubeEmpty || "No embedded YouTube videos yet"}
          </div>
          <p
            className="text-[11.5px] font-light max-w-sm"
            style={{ color: "var(--ink-faint)" }}
          >
            {t.youtubePasteHint ||
              "Click Embed URL above or paste a YouTube link anywhere in Aterves (Ctrl+V)."}
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
          {isListOrDetails ? (
            <div
              className="border rounded-[2px] divide-y"
              style={{ borderColor: "var(--rule)" }}
            >
              {viewMode === "details" && (
                <div
                  className="px-3 py-1.5 grid grid-cols-[1fr_140px_140px_120px] gap-3 text-[10px] font-mono-tech uppercase tracking-[0.08em]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-faint)",
                  }}
                >
                  <span>Name</span>
                  <span>Type</span>
                  <span>ID / Items</span>
                  <span className="text-right">Actions</span>
                </div>
              )}

              {visiblePlaylists.map((list) => {
                const isDrop = pl.dropTargetKey === `playlist:${list.id}`;
                return (
                  <div
                    key={list.id}
                    data-yt-drop={`playlist:${list.id}`}
                    onDoubleClick={() => pl.setActivePlaylist(list.id)}
                    className={`px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer ${
                      viewMode === "details"
                        ? "grid grid-cols-[1fr_140px_140px_120px]"
                        : ""
                    }`}
                    style={{
                      backgroundColor: isDrop ? "var(--accent-soft)" : undefined,
                    }}
                  >
                    <div
                      className="flex items-center gap-2 min-w-0"
                      onClick={() => pl.setActivePlaylist(list.id)}
                    >
                      <Folder
                        className="w-4 h-4 stroke-[1.4] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      {pl.renamingPlaylistId === list.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={pl.renameValue}
                          onChange={(e) => pl.setRenameValue(e.target.value)}
                          onBlur={() => pl.commitRenamePlaylist(list.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") pl.commitRenamePlaylist(list.id);
                            if (e.key === "Escape") pl.cancelRenamePlaylist();
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="h-6 px-1.5 border rounded-[2px] text-[12px] bg-[var(--bg-canvas)] outline-none"
                          style={{ borderColor: "var(--accent)" }}
                        />
                      ) : (
                        <span
                          className="text-[12.5px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {list.name}
                        </span>
                      )}
                    </div>
                    {viewMode === "details" && (
                      <>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          Playlist Folder
                        </span>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {list.itemIds.length} items
                        </span>
                      </>
                    )}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          pl.beginRenamePlaylist(list);
                        }}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--ink-muted)",
                        }}
                        title="Rename playlist"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          pl.deletePlaylist(list.id);
                        }}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--accent)",
                        }}
                        title="Delete playlist"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {visibleItems.map((item) => {
                const isDrop = pl.dropTargetKey === `video:${item.id}`;
                return (
                  <div
                    key={item.id}
                    data-yt-drop={`video:${item.id}`}
                    onPointerDown={(e) => pl.startPointerDrag(item.id, e)}
                    className={`px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] ${
                      viewMode === "details"
                        ? "grid grid-cols-[1fr_140px_140px_120px]"
                        : ""
                    }`}
                    style={{
                      backgroundColor: isDrop ? "var(--accent-soft)" : undefined,
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Film
                        className="w-4 h-4 stroke-[1.35] shrink-0"
                        style={{ color: "var(--ink-secondary)" }}
                      />
                      <span
                        className="text-[12.5px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {item.title}
                      </span>
                    </div>
                    {viewMode === "details" && (
                      <>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          YouTube Video
                        </span>
                        <span
                          className="text-[11px] font-mono-tech truncate"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.videoId}
                        </span>
                      </>
                    )}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenExternal(item.url)}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--ink-muted)",
                        }}
                        title={t.ctxOpenInBrowser || "Open in browser"}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      {pl.activePlaylistObj && (
                        <button
                          type="button"
                          onClick={() =>
                            pl.removeFromPlaylist(pl.activePlaylistObj!.id, item.id)
                          }
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink-muted)",
                          }}
                          title="Remove from playlist"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--accent)",
                        }}
                        title={t.youtubeRemove || "Remove"}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`grid gap-4 ${getGridClass(viewMode)}`}>
              {visiblePlaylists.map((list) => {
                const isDrop = pl.dropTargetKey === `playlist:${list.id}`;
                return (
                  <div
                    key={list.id}
                    data-yt-drop={`playlist:${list.id}`}
                    onClick={() => pl.setActivePlaylist(list.id)}
                    className="border rounded-[2px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                    style={{
                      backgroundColor: isDrop
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)",
                      borderColor: isDrop ? "var(--accent)" : "var(--rule)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Folder
                          className="w-5 h-5 stroke-[1.4] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                        {pl.renamingPlaylistId === list.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={pl.renameValue}
                            onChange={(e) => pl.setRenameValue(e.target.value)}
                            onBlur={() => pl.commitRenamePlaylist(list.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter")
                                pl.commitRenamePlaylist(list.id);
                              if (e.key === "Escape")
                                pl.cancelRenamePlaylist();
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="h-6 px-1.5 border rounded-[2px] text-[13px] bg-[var(--bg-canvas)] outline-none w-full"
                            style={{ borderColor: "var(--accent)" }}
                          />
                        ) : (
                          <span
                            className="text-[13.5px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {list.name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            pl.beginRenamePlaylist(list);
                          }}
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink-muted)",
                          }}
                          title="Rename playlist"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            pl.deletePlaylist(list.id);
                          }}
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--accent)",
                          }}
                          title="Delete playlist"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="pt-2 border-t flex items-center justify-between font-mono-tech text-[10px]"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-faint)",
                      }}
                    >
                      <span>PLAYLIST FOLDER</span>
                      <span>{list.itemIds.length} videos</span>
                    </div>
                  </div>
                );
              })}

              {visibleItems.map((item) => (
                <YoutubeEmbedCard
                  key={item.id}
                  item={item}
                  t={t}
                  onUpdate={handleUpdate}
                  onRemove={handleRemove}
                  onDownload={handleDownload}
                  onOpenExternal={handleOpenExternal}
                  onRemoveFromPlaylist={
                    pl.activePlaylistObj
                      ? () => pl.removeFromPlaylist(pl.activePlaylistObj!.id, item.id)
                      : undefined
                  }
                  dataYtDrop={`video:${item.id}`}
                  onPointerDown={(e) => pl.startPointerDrag(item.id, e)}
                  isDragging={pl.draggedVideo === item.id}
                  isDropTarget={pl.dropTargetKey === `video:${item.id}`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
