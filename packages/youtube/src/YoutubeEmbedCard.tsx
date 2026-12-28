import { useEffect, useState } from "react";
import { ExternalLink, Film, GripVertical, Music, Pencil, Trash2, X } from "lucide-react";
import { getYoutubeEmbedUrl, type EmbeddedYoutubeItem } from "./api";
import { pauseOtherEmbeds } from "./youtubeViewConfig";

export function YoutubeEmbedCard({
  item,
  t,
  onUpdate,
  onRemove,
  onDownload,
  onOpenExternal,
  onRemoveFromPlaylist,
  isDragging = false,
  isDropTarget = false,
  onPointerDown,
  dataYtDrop,
}: {
  item: EmbeddedYoutubeItem;
  t: Record<string, string>;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
  onRemoveFromPlaylist?: () => void;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  dataYtDrop?: string;
}) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);

  useEffect(() => {
    setTitle(item.title);
    setNote(item.note);
  }, [item.title, item.note]);

  return (
    <article
      data-yt-drop={dataYtDrop}
      onPointerDown={onPointerDown}
      className="border rounded-[2px] overflow-hidden flex flex-col transition-colors"
      style={{
        backgroundColor: isDropTarget ? "var(--accent-soft)" : "var(--bg-surface)",
        borderColor: isDropTarget ? "var(--accent)" : "var(--rule)",
        opacity: isDragging ? 0.5 : 1,
      }}
    >
      <div
        className="flex items-center justify-between px-2 py-1 border-b cursor-grab active:cursor-grabbing select-none"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-elevated)",
          color: "var(--ink-faint)",
        }}
        title="Drag to playlist or another video"
      >
        <div className="flex items-center gap-1 text-[9.5px] font-mono-tech uppercase tracking-wider">
          <GripVertical className="w-3 h-3 stroke-[1.5]" />
          <span>Drag</span>
        </div>
      </div>

      {/* Straight YouTube Embed */}
      <div className="w-full aspect-video bg-black">
        <iframe
          src={getYoutubeEmbedUrl(item.videoId)}
          title={item.title}
          className="w-full h-full border-0"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          onPointerDown={(event) => pauseOtherEmbeds(event.currentTarget)}
        />
      </div>

      {/* Title, Note & Actions */}
      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              const trimmed = title.trim();
              if (trimmed && trimmed !== item.title) {
                onUpdate(item.id, trimmed, note);
              }
            }}
            className="w-full bg-transparent text-[13px] font-normal outline-none border-b border-transparent focus:border-[var(--rule-strong)] pb-0.5 truncate"
            style={{ color: "var(--ink-primary)" }}
            title={title}
          />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              if (note !== item.note) {
                onUpdate(item.id, title.trim() || item.title, note);
              }
            }}
            placeholder={t.metaNotesPlaceholder || "Add a note…"}
            className="w-full bg-transparent text-[11.5px] font-light outline-none border-b border-transparent focus:border-[var(--rule)] pb-0.5 placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-muted)" }}
          />
        </div>

        <div
          className="pt-2 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="font-mono-tech text-[9.5px] truncate"
            style={{ color: "var(--ink-faint)" }}
          >
            {item.id} · {item.videoId}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(item.url, "mp4")}
              className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Download MP4 with yt-dlp"
            >
              <Film className="w-3 h-3 stroke-[1.3]" />
              <span>mp4</span>
            </button>
            <button
              type="button"
              onClick={() => onDownload(item.url, "mp3")}
              className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title="Download MP3 with yt-dlp"
            >
              <Music className="w-3 h-3 stroke-[1.3]" />
              <span>mp3</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenExternal(item.url)}
              className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title={t.ctxOpenInBrowser || "Open in browser"}
            >
              <ExternalLink className="w-3 h-3 stroke-[1.3]" />
            </button>
            {onRemoveFromPlaylist && (
              <button
                type="button"
                onClick={onRemoveFromPlaylist}
                className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
                title="Remove from playlist"
              >
                <X className="w-3 h-3 stroke-[1.3]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--accent)",
              }}
              title={t.youtubeRemove || "Remove"}
            >
              <Trash2 className="w-3 h-3 stroke-[1.3]" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
