import { generateId, getAtervesSdk } from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.torrent";
export const SIDECAR_NAME = "torrentd";

export type TorrentStatus =
  | "queued"
  | "downloading"
  | "seeding"
  | "paused"
  | "checking"
  | "error";

export interface TorrentItem {
  id: string;
  infoHash: string;
  name: string;
  magnetUri: string;
  torrentFilePath: string;
  category: string;
  saveDir: string;
  status: TorrentStatus;
  progress: number;
  totalBytes: number;
  downloadedBytes: number;
  uploadedBytes: number;
  downBps: number;
  upBps: number;
  peers: number;
  error: string;
  addedAt: number;
  completedAt: number;
}

interface TorrentRow extends Record<string, unknown> {
  id: string;
  info_hash: string;
  name: string;
  magnet_uri: string;
  torrent_file_path: string;
  category: string;
  save_dir: string;
  status: string;
  progress: number;
  total_bytes: number;
  downloaded_bytes: number;
  uploaded_bytes: number;
  error: string;
  added_at: number;
  completed_at: number;
}

interface SidecarSnapshot {
  type?: string;
  message?: string;
  torrents?: Array<{
    infoHash: string;
    name?: string;
    state?: TorrentStatus;
    progress?: number;
    totalBytes?: number;
    downloadedBytes?: number;
    uploadedBytes?: number;
    downBps?: number;
    upBps?: number;
    peers?: number;
    error?: string;
  }>;
  error?: string;
}

let schemaReady: Promise<void> | null = null;
let sidecarStarted = false;
let sidecarStartPromise: Promise<boolean> | null = null;
let sidecarError = "";
let unsubSidecar: (() => void) | null = null;

const liveStats = new Map<
  string,
  { downBps: number; upBps: number; peers: number; progress?: number; status?: TorrentStatus }
>();
const listeners = new Set<() => void>();

export function subscribeTorrentUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function notifyTorrentUpdated(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore subscriber errors
    }
  }
  getAtervesSdk().events.emit("statusbar:refresh");
}

export function getSidecarRuntimeState(): { running: boolean; error: string } {
  return { running: sidecarStarted, error: sidecarError };
}

function getDb() {
  return getAtervesSdk().createPluginDb(PLUGIN_ID);
}

function getKv() {
  return getAtervesSdk().createPluginStorage(PLUGIN_ID);
}

export function getPluginDir() {
  return getAtervesSdk().createPluginDir(PLUGIN_ID);
}

async function ensureSchema(): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = getDb();
      await db.execute(`
        CREATE TABLE IF NOT EXISTS torrents (
          id TEXT PRIMARY KEY,
          info_hash TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL DEFAULT '',
          magnet_uri TEXT NOT NULL DEFAULT '',
          torrent_file_path TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'General',
          save_dir TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'queued',
          progress REAL NOT NULL DEFAULT 0,
          total_bytes INTEGER NOT NULL DEFAULT 0,
          downloaded_bytes INTEGER NOT NULL DEFAULT 0,
          uploaded_bytes INTEGER NOT NULL DEFAULT 0,
          error TEXT NOT NULL DEFAULT '',
          added_at INTEGER NOT NULL,
          completed_at INTEGER NOT NULL DEFAULT 0
        )
      `);
      await db.execute(
        `CREATE INDEX IF NOT EXISTS idx_torrents_status_added ON torrents(status, added_at DESC)`
      );
      // Migrate legacy 32-char Base32 info_hash rows (e.g. SubsPlease magnets) to 40-char hex.
      const legacyRows = await db.query<{ id: string; info_hash: string }>(
        `SELECT id, info_hash FROM torrents WHERE length(info_hash) = 32`
      );
      for (const row of legacyRows) {
        const hex = normalizeInfoHash(String(row.info_hash));
        if (hex && hex !== row.info_hash && /^[0-9a-f]{40}$/.test(hex)) {
          await db
            .execute(`UPDATE OR IGNORE torrents SET info_hash = ?1 WHERE id = ?2`, [hex, row.id])
            .catch(() => undefined);
        }
      }
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32ToHex(input: string): string | null {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  if (clean.length !== 32) return null;
  let bits = 0;
  let value = 0;
  let hex = "";
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      hex += ((value >> bits) & 0xff).toString(16).padStart(2, "0");
    }
  }
  return hex.length === 40 ? hex : null;
}

export function normalizeInfoHash(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (/^[0-9a-f]{40}$/.test(trimmed)) return trimmed;
  if (trimmed.length === 32) {
    const decoded = base32ToHex(trimmed);
    if (decoded) return decoded;
  }
  return trimmed;
}

export function extractInfoHashFromMagnet(magnet: string): string {
  const match = magnet.match(/xt=urn:btih:([a-zA-Z0-9]+)/i);
  return match ? normalizeInfoHash(match[1]) : "";
}

export function extractDisplayNameFromMagnet(magnet: string): string {
  const match = magnet.match(/[?&]dn=([^&]+)/i);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1].replace(/\+/g, " "));
  } catch {
    return match[1];
  }
}

export async function getDefaultDownloadRoot(): Promise<string> {
  const custom = await getKv().get<string>("customDownloadRoot");
  if (custom && custom.trim()) {
    return custom.trim();
  }
  if (!getAtervesSdk().runtime.isTauri()) return "Plugins/Torrent";
  return getPluginDir().getRoot();
}

export async function setCustomDownloadRoot(path: string | null): Promise<void> {
  if (!path || !path.trim()) {
    await getKv().remove("customDownloadRoot");
  } else {
    await getKv().set("customDownloadRoot", path.trim());
  }
  notifyTorrentUpdated();
}

function rowToTorrent(row: TorrentRow): TorrentItem {
  const hash = normalizeInfoHash(String(row.info_hash));
  const live = liveStats.get(hash);
  return {
    id: String(row.id),
    infoHash: hash,
    name: String(row.name || hash || "Torrent"),
    magnetUri: String(row.magnet_uri ?? ""),
    torrentFilePath: String(row.torrent_file_path ?? ""),
    category: String(row.category || "General"),
    saveDir: String(row.save_dir ?? ""),
    status: (live?.status ?? row.status ?? "queued") as TorrentStatus,
    progress: live?.progress ?? Number(row.progress ?? 0),
    totalBytes: Number(row.total_bytes ?? 0),
    downloadedBytes: Number(row.downloaded_bytes ?? 0),
    uploadedBytes: Number(row.uploaded_bytes ?? 0),
    downBps: live?.downBps ?? 0,
    upBps: live?.upBps ?? 0,
    peers: live?.peers ?? 0,
    error: String(row.error ?? ""),
    addedAt: Number(row.added_at ?? 0),
    completedAt: Number(row.completed_at ?? 0),
  };
}

export async function ensureSidecarRunning(): Promise<boolean> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return false;
  if (sidecarStarted) return true;
  if (sidecarStartPromise) return sidecarStartPromise;

  sidecarStartPromise = (async () => {
    try {
      if (!unsubSidecar) {
        unsubSidecar = sdk.sidecar.onEvent(PLUGIN_ID, SIDECAR_NAME, (ev) => {
          if (ev.kind === "exit") {
            sidecarStarted = false;
            notifyTorrentUpdated();
            return;
          }
          if (ev.kind === "stderr" && ev.line) {
            sidecarError = ev.line;
            notifyTorrentUpdated();
            return;
          }
          if (ev.kind === "stdout" && ev.line) {
            void handleSidecarMessage(ev.line);
          }
        });
      }
      const defaultRoot = await getDefaultDownloadRoot();
      await sdk.sidecar.start(PLUGIN_ID, SIDECAR_NAME, ["--output-dir", defaultRoot]);
      sidecarStarted = true;
      sidecarError = "";
      notifyTorrentUpdated();
      return true;
    } catch (err) {
      sidecarStarted = false;
      sidecarError = err instanceof Error ? err.message : String(err);
      notifyTorrentUpdated();
      return false;
    } finally {
      sidecarStartPromise = null;
    }
  })();

  return sidecarStartPromise;
}

export async function stopSidecar(): Promise<void> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return;
  try {
    if (sidecarStarted) {
      await sendSidecarCommand({ cmd: "shutdown" }).catch(() => undefined);
    }
    await sdk.sidecar.stop(PLUGIN_ID, SIDECAR_NAME);
  } finally {
    sidecarStarted = false;
    unsubSidecar?.();
    unsubSidecar = null;
    notifyTorrentUpdated();
  }
}

async function sendSidecarCommand(payload: Record<string, unknown>): Promise<boolean> {
  const ok = await ensureSidecarRunning();
  if (!ok) return false;
  await getAtervesSdk().sidecar.send(PLUGIN_ID, SIDECAR_NAME, JSON.stringify(payload));
  return true;
}

async function handleSidecarMessage(rawLine: string): Promise<void> {
  let msg: SidecarSnapshot;
  try {
    msg = JSON.parse(rawLine) as SidecarSnapshot;
  } catch {
    return;
  }
  if (msg.message) {
    if (/failed|error/i.test(msg.message)) {
      sidecarError = msg.message;
      getAtervesSdk().notifications.error("Torrent engine error", msg.message, {
        source: PLUGIN_ID,
      });
    } else if (/ready/i.test(msg.message)) {
      sidecarError = "";
    }
  }
  if (msg.type === "status" && Array.isArray(msg.torrents)) {
    const db = getDb();
    for (const t of msg.torrents) {
      const hash = normalizeInfoHash(t.infoHash);
      liveStats.set(hash, {
        downBps: t.downBps ?? 0,
        upBps: t.upBps ?? 0,
        peers: t.peers ?? 0,
        progress: t.progress,
        status: t.state,
      });
      await db.execute(
        `UPDATE torrents
         SET name = COALESCE(NULLIF(?1, ''), name),
             status = ?2,
             progress = ?3,
             total_bytes = ?4,
             downloaded_bytes = ?5,
             uploaded_bytes = ?6,
             error = ?7
         WHERE info_hash = ?8`,
        [
          t.name ?? "",
          t.state ?? "queued",
          t.progress ?? 0,
          t.totalBytes ?? 0,
          t.downloadedBytes ?? 0,
          t.uploadedBytes ?? 0,
          t.error ?? "",
          hash,
        ]
      );
    }
    notifyTorrentUpdated();
  }
}

export async function listTorrents(): Promise<TorrentItem[]> {
  await ensureSchema();
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const rows = await getDb().query<TorrentRow>(
    `SELECT * FROM torrents ORDER BY added_at DESC`
  );
  return rows.map(rowToTorrent);
}

export async function addMagnetTorrent(
  magnetUri: string,
  category = "General",
  customSaveDir?: string
): Promise<TorrentItem> {
  await ensureSchema();
  const trimmed = magnetUri.trim();
  if (!trimmed.toLowerCase().startsWith("magnet:")) {
    throw new Error("URL must start with magnet:");
  }

  const infoHash = extractInfoHashFromMagnet(trimmed) || generateId("hash");
  const name = extractDisplayNameFromMagnet(trimmed) || `Magnet ${infoHash.slice(0, 8)}`;
  const cat = category.trim() || "General";
  const baseRoot = customSaveDir?.trim() || (await getDefaultDownloadRoot());
  const saveDir = customSaveDir?.trim()
    ? baseRoot
    : `${baseRoot.replace(/[\\/]+$/, "")}/${cat}`;
  const now = Math.floor(Date.now() / 1000);
  const id = generateId("tor");

  const db = getDb();
  await db.execute(
    `INSERT OR IGNORE INTO torrents (
      id, info_hash, name, magnet_uri, torrent_file_path, category, save_dir,
      status, progress, total_bytes, downloaded_bytes, uploaded_bytes, error, added_at, completed_at
    ) VALUES (?1, ?2, ?3, ?4, '', ?5, ?6, 'queued', 0, 0, 0, 0, '', ?7, 0)`,
    [id, infoHash, name, trimmed, cat, saveDir, now]
  );

  const sent = await sendSidecarCommand({
    cmd: "add_magnet",
    uri: trimmed,
    outputDir: saveDir,
  });

  if (sent) {
    await db.execute(`UPDATE torrents SET status = 'downloading' WHERE info_hash = ?1`, [infoHash]);
  }
  notifyTorrentUpdated();

  const rows = await db.query<TorrentRow>(`SELECT * FROM torrents WHERE info_hash = ?1`, [infoHash]);
  return rowToTorrent(rows[0]);
}

export async function addTorrentFile(
  filePath: string,
  category = "General",
  customSaveDir?: string
): Promise<TorrentItem> {
  await ensureSchema();
  const fileName = filePath.split(/[\\/]/).pop() ?? "torrent";
  const infoHash = `file:${fileName.toLowerCase()}`;
  const cat = category.trim() || "General";
  const baseRoot = customSaveDir?.trim() || (await getDefaultDownloadRoot());
  const saveDir = customSaveDir?.trim()
    ? baseRoot
    : `${baseRoot.replace(/[\\/]+$/, "")}/${cat}`;
  const now = Math.floor(Date.now() / 1000);
  const id = generateId("tor");

  const db = getDb();
  await db.execute(
    `INSERT OR IGNORE INTO torrents (
      id, info_hash, name, magnet_uri, torrent_file_path, category, save_dir,
      status, progress, total_bytes, downloaded_bytes, uploaded_bytes, error, added_at, completed_at
    ) VALUES (?1, ?2, ?3, '', ?4, ?5, ?6, 'queued', 0, 0, 0, 0, '', ?7, 0)`,
    [id, infoHash, fileName.replace(/\.torrent$/i, ""), filePath, cat, saveDir, now]
  );

  const sent = await sendSidecarCommand({
    cmd: "add_torrent_file",
    path: filePath,
    outputDir: saveDir,
  });
  if (sent) {
    await db.execute(`UPDATE torrents SET status = 'downloading' WHERE info_hash = ?1`, [infoHash]);
  }
  notifyTorrentUpdated();

  const rows = await db.query<TorrentRow>(`SELECT * FROM torrents WHERE info_hash = ?1`, [infoHash]);
  return rowToTorrent(rows[0]);
}

export async function setTorrentAction(
  item: TorrentItem,
  action: "pause" | "resume" | "recheck" | "remove"
): Promise<void> {
  await ensureSchema();
  const db = getDb();
  if (action === "remove") {
    await sendSidecarCommand({ cmd: "remove", infoHash: item.infoHash }).catch(() => false);
    await db.execute(`DELETE FROM torrents WHERE id = ?1`, [item.id]);
    liveStats.delete(item.infoHash);
  } else if (action === "pause") {
    await sendSidecarCommand({ cmd: "pause", infoHash: item.infoHash }).catch(() => false);
    await db.execute(`UPDATE torrents SET status = 'paused' WHERE id = ?1`, [item.id]);
  } else if (action === "resume") {
    await sendSidecarCommand({ cmd: "resume", infoHash: item.infoHash }).catch(() => false);
    await db.execute(`UPDATE torrents SET status = 'downloading' WHERE id = ?1`, [item.id]);
  } else if (action === "recheck") {
    await sendSidecarCommand({
      cmd: "recheck",
      infoHash: item.infoHash,
      saveDir: item.saveDir,
    }).catch(() => false);
    await db.execute(`UPDATE torrents SET status = 'checking' WHERE id = ?1`, [item.id]);
  }
  notifyTorrentUpdated();
}

export async function relinkTorrentFolder(item: TorrentItem): Promise<string | null> {
  const picked = await getPluginDir().pickCustomRoot(`Locate existing files for ${item.name}`);
  if (!picked) return null;
  await ensureSchema();
  await getDb().execute(`UPDATE torrents SET save_dir = ?1, status = 'checking' WHERE id = ?2`, [
    picked,
    item.id,
  ]);
  await sendSidecarCommand({
    cmd: "recheck",
    infoHash: item.infoHash,
    saveDir: picked,
  }).catch(() => false);
  notifyTorrentUpdated();
  return picked;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
