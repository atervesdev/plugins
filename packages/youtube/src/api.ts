import {
  generateId,
  getAtervesSdk,
  type PluginSearchHit,
} from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.youtube";

export interface EmbeddedYoutubeItem {
  id: string;
  workspaceId: string;
  videoId: string;
  url: string;
  title: string;
  note: string;
  createdAt: number;
}

export interface YoutubePlaylist {
  id: string;
  name: string;
  itemIds: string[];
}

interface YoutubeRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  video_id: string;
  url: string;
  title: string;
  note: string;
  created_at: number;
}

const PLAYLISTS_STORAGE_KEY = "playlists:v1";

let schemaReady: Promise<void> | null = null;
const changeListeners = new Set<() => void>();

export function subscribeYoutubeData(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}

function notifyYoutubeChanged(): void {
  for (const fn of changeListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function getDb() {
  return getAtervesSdk().createPluginDb(PLUGIN_ID);
}

async function ensureSchema(): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = getDb();
      await db.execute(`
        CREATE TABLE IF NOT EXISTS embedded_youtube (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          video_id TEXT NOT NULL,
          url TEXT NOT NULL,
          title TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        )
      `);
      await db.execute(
        `CREATE INDEX IF NOT EXISTS idx_embedded_youtube_ws ON embedded_youtube(workspace_id, created_at DESC)`
      );
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

function rowToItem(row: YoutubeRow): EmbeddedYoutubeItem {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    videoId: String(row.video_id),
    url: String(row.url),
    title: String(row.title ?? ""),
    note: String(row.note ?? ""),
    createdAt: Number(row.created_at ?? 0),
  };
}

export function extractYoutubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (u.pathname === "/watch") {
        const v = u.searchParams.get("v");
        return v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const parts = u.pathname.split("/").filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live")
      ) {
        const id = parts[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getYoutubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&enablejsapi=1&origin=${encodeURIComponent(
    window.location.origin
  )}`;
}

async function fetchYoutubeOembedTitle(videoId: string): Promise<string | null> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return null;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    watchUrl
  )}&format=json`;
  try {
    const res = await sdk.net.fetchText(PLUGIN_ID, oembedUrl, {
      timeoutMs: 8000,
    });
    const parsed = JSON.parse(res.body) as { title?: unknown };
    if (typeof parsed.title === "string" && parsed.title.trim()) {
      return parsed.title.trim();
    }
  } catch {
    // offline or blocked
  }
  return null;
}

export async function listEmbeddedYoutube(
  workspaceId: string
): Promise<EmbeddedYoutubeItem[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) return [];
  await ensureSchema();
  const rows = await getDb().query<YoutubeRow>(
    `SELECT * FROM embedded_youtube WHERE workspace_id = ?1 ORDER BY created_at DESC`,
    [workspaceId]
  );
  return rows.map(rowToItem);
}

export async function addEmbeddedYoutube(
  workspaceId: string,
  videoId: string,
  url: string,
  title: string,
  note = ""
): Promise<EmbeddedYoutubeItem> {
  await ensureSchema();
  const resolvedTitle =
    title.trim() ||
    (await fetchYoutubeOembedTitle(videoId)) ||
    `YouTube (${videoId})`;
  const id = `YT-${generateId("yt").slice(0, 8).toUpperCase()}`;
  const now = Math.floor(Date.now() / 1000);

  await getDb().execute(
    `INSERT INTO embedded_youtube (id, workspace_id, video_id, url, title, note, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    [id, workspaceId, videoId, url, resolvedTitle, note, now]
  );

  notifyYoutubeChanged();
  return {
    id,
    workspaceId,
    videoId,
    url,
    title: resolvedTitle,
    note,
    createdAt: now,
  };
}

export async function updateEmbeddedYoutube(
  id: string,
  title: string,
  note: string
): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  await getDb().execute(
    `UPDATE embedded_youtube SET title = ?2, note = ?3 WHERE id = ?1`,
    [id, title, note]
  );
  notifyYoutubeChanged();
}

export async function removeEmbeddedYoutube(id: string): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  await getDb().execute(`DELETE FROM embedded_youtube WHERE id = ?1`, [id]);
  notifyYoutubeChanged();
}

export async function loadYoutubePlaylists(): Promise<YoutubePlaylist[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return [];
  try {
    const val = await sdk
      .createPluginStorage(PLUGIN_ID)
      .get<YoutubePlaylist[]>(PLAYLISTS_STORAGE_KEY);
    return Array.isArray(val) ? val : [];
  } catch {
    return [];
  }
}

export async function saveYoutubePlaylists(
  playlists: YoutubePlaylist[]
): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  await sdk
    .createPluginStorage(PLUGIN_ID)
    .set(PLAYLISTS_STORAGE_KEY, playlists);
}

function parentDirOf(filePath: string): string | null {
  const trimmed = filePath.trim();
  if (!trimmed) return null;
  const idx = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  if (idx <= 0) return null;
  return trimmed.slice(0, idx);
}

export async function downloadYoutubeVideo(
  workspaceId: string,
  relDir: string,
  url: string,
  format: "mp4" | "mp3" = "mp4"
): Promise<string> {
  const sdk = getAtervesSdk();
  const fsApi = sdk.createPluginFs(PLUGIN_ID);
  const outDir = await fsApi.resolvePath(workspaceId, relDir, {
    createDir: true,
  });

  const jobId = `ytdlp-${Date.now()}`;
  const vid = extractYoutubeVideoId(url);
  const labelTarget = vid ? `YouTube (${vid}).${format}` : `YouTube.${format}`;

  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile: labelTarget,
    outputPath: outDir,
    progress: 5,
    status: "running",
    detail: `Starting yt-dlp (${format.toUpperCase()})…`,
  });

  const outTemplate = `${outDir.replace(/[\\/]+$/, "")}/%(title).120B.%(ext)s`;
  const args: string[] = [
    "--newline",
    "--progress",
    "--no-playlist",
    "--restrict-filenames",
    "-o",
    outTemplate,
  ];

  // If FFmpeg is installed at a custom path, tell yt-dlp where to find it
  try {
    const tools = await sdk.media.checkTools();
    if (tools.ffmpegFound && tools.ffmpegPath) {
      const ffDir = parentDirOf(tools.ffmpegPath);
      if (ffDir) {
        args.push("--ffmpeg-location", ffDir);
      }
    }
  } catch {
    // non-fatal
  }

  if (format === "mp3") {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
  } else {
    args.push(
      "-f",
      "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
      "--merge-output-format",
      "mp4"
    );
  }
  args.push(url);

  let detectedOutputPath = outDir;
  let lastStderr = "";
  let lastProgress = 5;

  const parseLine = (line: string, isErr: boolean) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (isErr) lastStderr = trimmed;

    const destMatch = trimmed.match(/^\[download\] Destination:\s+(.+)$/);
    if (destMatch) {
      detectedOutputPath = destMatch[1].trim();
    }
    const mergeMatch = trimmed.match(
      /^\[Merger\] Merging formats into "(.+)"$/
    );
    if (mergeMatch) {
      detectedOutputPath = mergeMatch[1].trim();
    }
    const extractMatch = trimmed.match(
      /^\[ExtractAudio\] Destination:\s+(.+)$/
    );
    if (extractMatch) {
      detectedOutputPath = extractMatch[1].trim();
    }

    const pctMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
    if (pctMatch) {
      const pct = Math.min(95, Math.max(5, Math.round(Number(pctMatch[1]))));
      if (pct !== lastProgress) {
        lastProgress = pct;
        void sdk.jobs.emit(PLUGIN_ID, {
          id: jobId,
          targetFile: labelTarget,
          outputPath: detectedOutputPath,
          progress: pct,
          status: "running",
          detail: trimmed.slice(0, 96),
        });
      }
    }
  };

  const res = await sdk.process.spawnStream(
    PLUGIN_ID,
    "yt-dlp",
    args,
    {
      onStdoutLine: (line) => parseLine(line, false),
      onStderrLine: (line) => parseLine(line, true),
    },
    { splitCr: true }
  );

  if (!res.success) {
    const detail =
      res.errorMessage || lastStderr || `yt-dlp exited with code ${res.exitCode}`;
    await sdk.jobs.emit(PLUGIN_ID, {
      id: jobId,
      targetFile: labelTarget,
      outputPath: detectedOutputPath,
      progress: 100,
      status: "error",
      detail,
    });
    throw new Error(detail);
  }

  await sdk.jobs.emit(PLUGIN_ID, {
    id: jobId,
    targetFile: labelTarget,
    outputPath: detectedOutputPath,
    progress: 100,
    status: "done",
    detail: `Saved ${format.toUpperCase()}`,
  });

  return jobId;
}

export async function searchEmbeddedYoutube(
  query: string,
  opts: { activeWorkspaceId: string; scopeAll: boolean }
): Promise<PluginSearchHit[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return [];
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  await ensureSchema();
  const db = getDb();
  const rows = opts.scopeAll
    ? await db.query<YoutubeRow>(
        `SELECT * FROM embedded_youtube ORDER BY created_at DESC LIMIT 200`
      )
    : await db.query<YoutubeRow>(
        `SELECT * FROM embedded_youtube WHERE workspace_id = ?1 ORDER BY created_at DESC LIMIT 200`,
        [opts.activeWorkspaceId]
      );

  const hits: PluginSearchHit[] = [];
  for (const row of rows) {
    const item = rowToItem(row);
    const titleHit = item.title.toLowerCase().includes(trimmed);
    const noteHit = item.note.toLowerCase().includes(trimmed);
    const urlHit = item.url.toLowerCase().includes(trimmed);
    if (!titleHit && !noteHit && !urlHit) continue;
    hits.push({
      id: `youtube:${item.id}`,
      pluginId: PLUGIN_ID,
      kindLabel: "YOUTUBE",
      title: item.title,
      subtitle: `YouTube · ${item.videoId}`,
      snippet: item.note || item.url,
      score: titleHit ? 90 : 72,
    });
    if (hits.length >= 25) break;
  }
  return hits;
}
