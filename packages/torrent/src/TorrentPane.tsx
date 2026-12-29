import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Download,
  ExternalLink,
  File as FileIcon,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderSearch,
  Magnet,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { getAtervesSdk, type PluginDirEntry } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  addMagnetTorrent,
  addTorrentFile,
  ensureSidecarRunning,
  formatBytes,
  getDefaultDownloadRoot,
  getPluginDir,
  getSidecarRuntimeState,
  listTorrents,
  relinkTorrentFolder,
  setTorrentAction,
  subscribeTorrentUpdates,
  type TorrentItem,
} from "./api";

const CATEGORIES = ["General", "Videos", "Software", "Archive", "Games"] as const;

export function TorrentPane() {
  const sdk = getAtervesSdk();
  const { Button, Input, Modal, Badge, SectionLabel, SegmentedButton } = sdk.ui;

  const [torrents, setTorrents] = useState<TorrentItem[]>([]);
  const [downloadRoot, setDownloadRoot] = useState("Plugins/Torrent");
  const [viewMode, setViewMode] = useState<"torrents" | "files">("torrents");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sidecarState, setSidecarState] = useState(() => getSidecarRuntimeState());

  const [browsePath, setBrowsePath] = useState("");
  const [browseEntries, setBrowseEntries] = useState<PluginDirEntry[]>([]);
  const [browsing, setBrowsing] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [magnetInput, setMagnetInput] = useState("");
  const [categoryInput, setCategoryInput] = useState<string>("General");
  const [adding, setAdding] = useState(false);

  const loadFiles = useCallback(async (relDir: string) => {
    setBrowsing(true);
    try {
      const list = await getPluginDir().listDir(relDir || undefined);
      setBrowseEntries(list);
    } catch (err) {
      setBrowseEntries([]);
      sdk.notifications.error("Failed to list folder", err, { source: PLUGIN_ID });
    } finally {
      setBrowsing(false);
    }
  }, [sdk.notifications]);

  useEffect(() => {
    if (viewMode === "files") {
      void loadFiles(browsePath);
    }
  }, [viewMode, browsePath, loadFiles]);

  const handleOpenPath = async (relPath?: string) => {
    try {
      await getPluginDir().open(relPath);
    } catch (err) {
      sdk.notifications.error("Failed to open", err, { source: PLUGIN_ID });
    }
  };

  const handleRevealPath = async (relPath?: string) => {
    try {
      await getPluginDir().reveal(relPath);
    } catch (err) {
      sdk.notifications.error("Failed to reveal in Explorer", err, { source: PLUGIN_ID });
    }
  };

  const handleBrowseUp = () => {
    const parts = browsePath.split("/").filter(Boolean);
    parts.pop();
    setBrowsePath(parts.join("/"));
  };

  const load = useCallback(async () => {
    const [list, root] = await Promise.all([
      listTorrents().catch(() => []),
      getDefaultDownloadRoot().catch(() => "Plugins/Torrent"),
    ]);
    setTorrents(list);
    setDownloadRoot(root);
    setSidecarState(getSidecarRuntimeState());
  }, []);

  useEffect(() => {
    void load();
    void ensureSidecarRunning().then(() => setSidecarState(getSidecarRuntimeState()));
    return subscribeTorrentUpdates(() => {
      void load();
    });
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set<string>(["All", ...CATEGORIES]);
    for (const t of torrents) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set);
  }, [torrents]);

  const filtered = useMemo(() => {
    return torrents.filter((t) => {
      if (categoryFilter !== "All" && t.category !== categoryFilter) return false;
      if (statusFilter === "active" && t.status !== "downloading" && t.status !== "checking") {
        return false;
      }
      if (statusFilter === "seeding" && t.status !== "seeding") return false;
      if (statusFilter === "paused" && t.status !== "paused") return false;
      return true;
    });
  }, [torrents, categoryFilter, statusFilter]);

  const totalDown = useMemo(() => torrents.reduce((s, t) => s + t.downBps, 0), [torrents]);
  const totalUp = useMemo(() => torrents.reduce((s, t) => s + t.upBps, 0), [torrents]);

  const handleAddMagnet = async () => {
    const raw = magnetInput.trim();
    if (!raw || adding) return;
    setAdding(true);
    try {
      await addMagnetTorrent(raw, categoryInput);
      setMagnetInput("");
      setShowAddModal(false);
      sdk.notifications.success("Magnet added", { source: PLUGIN_ID });
    } catch (err) {
      sdk.notifications.error("Failed to add magnet", err, { source: PLUGIN_ID });
    } finally {
      setAdding(false);
    }
  };

  const handlePickTorrentFile = async () => {
    const picked = await sdk.dialogs.open({
      title: "Select .torrent File",
      filters: [{ name: "Torrent", extensions: ["torrent"] }],
    });
    if (typeof picked === "string" && picked) {
      try {
        await addTorrentFile(picked, categoryInput);
        sdk.notifications.success(".torrent added", { source: PLUGIN_ID });
      } catch (err) {
        sdk.notifications.error("Failed to add .torrent", err, { source: PLUGIN_ID });
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Header Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-[var(--accent)]" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider">
            Torrent
          </span>
          <Badge tone={sidecarState.running ? "accent" : "neutral"} mono>
            {sidecarState.running ? "ENGINE READY" : "ENGINE OFFLINE"}
          </Badge>
          <button
            type="button"
            onClick={() => void handleRevealPath()}
            title="Open download folder in Explorer"
            className="hidden border-0 bg-transparent font-mono text-[10px] text-[var(--ink-secondary)] hover:text-[var(--accent)] md:inline"
          >
            {downloadRoot}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-2 font-mono text-[10px] text-[var(--ink-secondary)]">
            <span className="flex items-center gap-0.5">
              <ArrowDown className="h-3 w-3 text-emerald-400" />
              {formatBytes(totalDown)}/s
            </span>
            <span className="flex items-center gap-0.5">
              <ArrowUp className="h-3 w-3 text-sky-400" />
              {formatBytes(totalUp)}/s
            </span>
          </span>
          <Button variant="outline" size="xs" onClick={() => void handlePickTorrentFile()}>
            <FilePlus2 className="mr-1 h-3.5 w-3.5" />
            .torrent
          </Button>
          <Button variant="accent" size="xs" onClick={() => setShowAddModal(true)}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add Magnet
          </Button>
        </div>
      </header>

      {/* Sidecar notice if binary not yet built or runtime error occurred */}
      {sidecarState.error && (
        <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {sidecarState.running ? sidecarState.error : `Bundled sidecar unavailable: ${sidecarState.error}`}
          </span>
          {!sidecarState.running && (
            <Button
              variant="ghost"
              size="xs"
              className="ml-auto shrink-0"
              onClick={() => void ensureSidecarRunning().then(() => setSidecarState(getSidecarRuntimeState()))}
            >
              <RefreshCw className="mr-1 h-3 w-3" />
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <SegmentedButton
            active={viewMode === "torrents"}
            size="xs"
            onClick={() => setViewMode("torrents")}
          >
            TORRENTS
          </SegmentedButton>
          <SegmentedButton
            active={viewMode === "files"}
            size="xs"
            onClick={() => setViewMode("files")}
          >
            FILES
          </SegmentedButton>
          {viewMode === "torrents" && (
            <>
              <span className="mx-1 h-3.5 w-px bg-[var(--rule)]" />
              {["all", "active", "seeding", "paused"].map((st) => (
                <SegmentedButton
                  key={st}
                  active={statusFilter === st}
                  size="xs"
                  onClick={() => setStatusFilter(st)}
                >
                  {st.toUpperCase()}
                </SegmentedButton>
              ))}
            </>
          )}
        </div>
        {viewMode === "torrents" ? (
          <div className="flex flex-wrap items-center gap-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded border-0 px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  categoryFilter === cat
                    ? "bg-[var(--accent)]/20 text-[var(--accent)]"
                    : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="xs"
              disabled={!browsePath}
              onClick={handleBrowseUp}
              title="Up one folder"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="max-w-xs truncate font-mono text-[10px] text-[var(--ink-secondary)]">
              Plugins/Torrent{browsePath ? `/${browsePath}` : ""}
            </span>
            <Button
              variant="ghost"
              size="xs"
              disabled={browsing}
              onClick={() => void loadFiles(browsePath)}
              title="Refresh folder"
            >
              <RefreshCw className={browsing ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => void handleRevealPath(browsePath || undefined)}
            >
              <FolderOpen className="mr-1 h-3 w-3 shrink-0" />
              Explorer
            </Button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {viewMode === "files" ? (
          browseEntries.length === 0 ? (
            <div className="flex w-full flex-1 flex-col items-center justify-center gap-2 py-16 text-center text-xs text-[var(--ink-secondary)]">
              <Folder className="h-8 w-8 opacity-30" />
              <span>{browsing ? "Loading files..." : "This folder is empty."}</span>
            </div>
          ) : (
            <div className="overflow-hidden rounded border border-[var(--rule)] bg-[var(--bg-surface)]">
              {browseEntries.map((entry) => (
                <div
                  key={entry.relPath}
                  onDoubleClick={() => {
                    if (entry.isDir) setBrowsePath(entry.relPath);
                    else void handleOpenPath(entry.relPath);
                  }}
                  className="flex items-center justify-between gap-3 border-b border-solid border-[var(--rule)] px-3 py-2 text-xs last:border-b-0 hover:bg-[var(--bg-canvas)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (entry.isDir) setBrowsePath(entry.relPath);
                      else void handleOpenPath(entry.relPath);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left text-[var(--ink-primary)]"
                  >
                    {entry.isDir ? (
                      <Folder className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                    ) : (
                      <FileIcon className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                    )}
                    <span className="truncate">{entry.name}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {!entry.isDir && (
                      <span className="font-mono text-[10px] text-[var(--ink-secondary)]">
                        {formatBytes(entry.sizeBytes)}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      title={entry.isDir ? "Open folder" : "Open with default app"}
                      onClick={() => {
                        if (entry.isDir) setBrowsePath(entry.relPath);
                        else void handleOpenPath(entry.relPath);
                      }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      title="Reveal in Windows Explorer"
                      onClick={() => void handleRevealPath(entry.relPath)}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--ink-secondary)]">
            <Magnet className="h-8 w-8 opacity-30" />
            <span>No torrents yet. Paste a magnet link, pick a .torrent file, or click a magnet link in your browser.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((t) => {
              const pct = Math.max(0, Math.min(100, Math.round(t.progress * 100)));
              return (
                <div
                  key={t.id}
                  className="rounded border border-[var(--rule)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold">{t.name}</span>
                        <Badge mono>{t.category}</Badge>
                        <Badge tone={t.status === "seeding" || t.status === "downloading" ? "accent" : "neutral"} mono>
                          {t.status.toUpperCase()}
                        </Badge>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] text-[var(--ink-secondary)]">
                        {t.saveDir}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {t.status === "paused" || t.status === "queued" ? (
                        <Button
                          variant="ghost"
                          size="xs"
                          title="Resume"
                          onClick={() => void setTorrentAction(t, "resume")}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="xs"
                          title="Pause"
                          onClick={() => void setTorrentAction(t, "pause")}
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="xs"
                        title="Browse files in folder"
                        onClick={() => {
                          setBrowsePath(t.category || "");
                          setViewMode("files");
                        }}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        title="Relink / Rematch existing files for seeding"
                        onClick={() => void relinkTorrentFolder(t)}
                      >
                        <FolderSearch className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        title="Remove from list (keeps files)"
                        onClick={() => void setTorrentAction(t, "remove")}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-[var(--bg-canvas)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[var(--ink-secondary)]">
                    <span>
                      {pct}% · {formatBytes(t.downloadedBytes)} / {formatBytes(t.totalBytes)}
                    </span>
                    <span>
                      ↓ {formatBytes(t.downBps)}/s · ↑ {formatBytes(t.upBps)}/s · {t.peers} peer(s)
                    </span>
                  </div>
                  {t.error && (
                    <div className="mt-1.5 break-words rounded border border-red-500/30 bg-red-500/10 px-2 py-1 font-mono text-[10px] text-red-300">
                      {t.error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAddModal && (
        <Modal
          title="Add Magnet Link"
          subtitle="Files download to your category folder under Plugins/Torrent (or custom root)."
          size="sm"
          onClose={() => setShowAddModal(false)}
        >
          <div className="space-y-3">
            <div>
              <SectionLabel>Magnet URI</SectionLabel>
              <Input
                placeholder="magnet:?xt=urn:btih:..."
                value={magnetInput}
                onChange={(e) => setMagnetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAddMagnet();
                }}
                autoFocus
                mono
                className="mt-1 w-full"
              />
            </div>
            <div>
              <SectionLabel>Category / Subfolder</SectionLabel>
              <Input
                placeholder="General"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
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
                disabled={!magnetInput.trim() || adding}
                onClick={() => void handleAddMagnet()}
              >
                {adding ? "Adding..." : "Add Torrent"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
