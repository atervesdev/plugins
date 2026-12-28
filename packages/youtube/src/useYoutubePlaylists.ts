import { useCallback, useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  loadYoutubePlaylists,
  saveYoutubePlaylists,
  type EmbeddedYoutubeItem,
  type YoutubePlaylist,
} from "./api";

interface UseYoutubePlaylistsOptions {
  items: EmbeddedYoutubeItem[];
  onDuplicateItem: (
    videoId: string,
    url: string,
    title: string
  ) => Promise<EmbeddedYoutubeItem | undefined>;
}

export function useYoutubePlaylists({
  items,
  onDuplicateItem,
}: UseYoutubePlaylistsOptions) {
  const [playlists, setPlaylists] = useState<YoutubePlaylist[]>([]);
  const [playlistName, setPlaylistName] = useState("");
  const [activePlaylist, setActivePlaylist] = useState("");
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [draggedVideo, setDraggedVideo] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  useEffect(() => {
    void loadYoutubePlaylists().then(setPlaylists);
  }, []);

  const persistPlaylists = useCallback((next: YoutubePlaylist[]) => {
    setPlaylists(next);
    void saveYoutubePlaylists(next).catch(console.error);
  }, []);

  const activePlaylistObj =
    playlists.find((list) => list.id === activePlaylist) ?? null;

  const createPlaylist = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      persistPlaylists([
        ...playlists,
        { id: `playlist-${Date.now()}`, name: trimmed, itemIds: [] },
      ]);
      setPlaylistName("");
    },
    [persistPlaylists, playlists]
  );

  const deletePlaylist = useCallback(
    (listId: string) => {
      persistPlaylists(playlists.filter((p) => p.id !== listId));
      if (activePlaylist === listId) setActivePlaylist("");
    },
    [activePlaylist, persistPlaylists, playlists]
  );

  const beginRenamePlaylist = useCallback((list: YoutubePlaylist) => {
    setRenamingPlaylistId(list.id);
    setRenameValue(list.name);
  }, []);

  const cancelRenamePlaylist = useCallback(() => {
    setRenamingPlaylistId(null);
  }, []);

  const commitRenamePlaylist = useCallback(
    (listId: string) => {
      const trimmed = renameValue.trim();
      if (trimmed) {
        persistPlaylists(
          playlists.map((list) =>
            list.id === listId ? { ...list, name: trimmed } : list
          )
        );
      }
      setRenamingPlaylistId(null);
    },
    [persistPlaylists, playlists, renameValue]
  );

  const assignToPlaylist = useCallback(
    async (listId: string, videoIdOverride?: string, copyOverride?: boolean) => {
      const vid = videoIdOverride || draggedVideo;
      if (!vid) return;
      const shouldCopy = copyOverride ?? false;
      if (shouldCopy) {
        const source = items.find((i) => i.id === vid);
        const created = source
          ? await onDuplicateItem(source.videoId, source.url, source.title)
          : undefined;
        const targetId = created?.id ?? vid;
        persistPlaylists(
          playlists.map((list) =>
            list.id === listId
              ? { ...list, itemIds: [...new Set([...list.itemIds, targetId])] }
              : list
          )
        );
      } else {
        persistPlaylists(
          playlists.map((list) =>
            list.id === listId
              ? { ...list, itemIds: [...new Set([...list.itemIds, vid])] }
              : { ...list, itemIds: list.itemIds.filter((id) => id !== vid) }
          )
        );
      }
      setDraggedVideo(null);
      setDropTargetKey(null);
    },
    [draggedVideo, items, onDuplicateItem, persistPlaylists, playlists]
  );

  const createPlaylistFromPair = useCallback(
    (targetItem: EmbeddedYoutubeItem, draggedId: string) => {
      if (!draggedId || draggedId === targetItem.id) return;
      const baseName = `Playlist ${playlists.length + 1}`;
      const cleaned = playlists.map((list) => ({
        ...list,
        itemIds: list.itemIds.filter(
          (id) => id !== draggedId && id !== targetItem.id
        ),
      }));
      const newList: YoutubePlaylist = {
        id: `playlist-${Date.now()}`,
        name: baseName,
        itemIds: [targetItem.id, draggedId],
      };
      persistPlaylists([...cleaned, newList]);
      setDraggedVideo(null);
      setDropTargetKey(null);
    },
    [persistPlaylists, playlists]
  );

  const removeFromPlaylist = useCallback(
    (listId: string, itemId: string) => {
      persistPlaylists(
        playlists.map((list) =>
          list.id === listId
            ? { ...list, itemIds: list.itemIds.filter((id) => id !== itemId) }
            : list
        )
      );
    },
    [persistPlaylists, playlists]
  );

  const startPointerDrag = useCallback(
    (videoId: string, e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button, input, textarea, select, a, iframe")) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let active = false;

      const onMove = (ev: PointerEvent) => {
        if (!active) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
          active = true;
          setDraggedVideo(videoId);
        }
        const el = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest("[data-yt-drop]") as HTMLElement | null;
        const key = el?.getAttribute("data-yt-drop") ?? null;
        setDropTargetKey(key && key !== `video:${videoId}` ? key : null);
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (!active) return;
        const el = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest("[data-yt-drop]") as HTMLElement | null;
        const key = el?.getAttribute("data-yt-drop") ?? "";
        if (key.startsWith("playlist:")) {
          void assignToPlaylist(
            key.slice("playlist:".length),
            videoId,
            ev.ctrlKey || ev.altKey ? true : undefined
          );
        } else if (key.startsWith("video:")) {
          const targetId = key.slice("video:".length);
          const targetItem = items.find((i) => i.id === targetId);
          if (targetItem && targetId !== videoId) {
            createPlaylistFromPair(targetItem, videoId);
          }
        }
        setDraggedVideo(null);
        setDropTargetKey(null);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [assignToPlaylist, createPlaylistFromPair, items]
  );

  return {
    playlists,
    playlistName,
    setPlaylistName,
    activePlaylist,
    setActivePlaylist,
    activePlaylistObj,
    renamingPlaylistId,
    renameValue,
    setRenameValue,
    draggedVideo,
    dropTargetKey,
    createPlaylist,
    deletePlaylist,
    beginRenamePlaylist,
    cancelRenamePlaylist,
    commitRenamePlaylist,
    removeFromPlaylist,
    startPointerDrag,
  };
}
