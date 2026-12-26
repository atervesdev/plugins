import { getAtervesSdk, type PluginWalkedFile } from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.storage";

export interface StorageFolderStat {
  relPath: string;
  name: string;
  bytes: number;
  fileCount: number;
  sharePct: number;
}

export interface StorageCategoryStat {
  category: string;
  bytes: number;
  fileCount: number;
  sharePct: number;
}

export interface StorageFileStat {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modified: string;
}

export interface StorageAnalysis {
  workspaceId: string;
  totalBytes: number;
  totalFiles: number;
  totalFolders: number;
  folders: StorageFolderStat[];
  categories: StorageCategoryStat[];
  largestFiles: StorageFileStat[];
}

export interface DuplicateFile {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modifiedUnix: number;
  modified: string;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  wastedBytes: number;
  files: DuplicateFile[];
}

function roundPct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export async function analyzeWorkspaceStorage(
  workspaceId: string,
  includeIgnored = false
): Promise<StorageAnalysis> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) {
    return {
      workspaceId,
      totalBytes: 0,
      totalFiles: 0,
      totalFolders: 0,
      folders: [],
      categories: [],
      largestFiles: [],
    };
  }

  const fsApi = sdk.createPluginFs(PLUGIN_ID);
  const walk = await fsApi.walkWorkspace(workspaceId, { includeIgnored });

  let totalBytes = 0;
  const folderMap = new Map<
    string,
    { relPath: string; name: string; bytes: number; fileCount: number }
  >();
  const categoryMap = new Map<string, { bytes: number; fileCount: number }>();

  for (const f of walk.files) {
    totalBytes += f.bytes;

    const norm = f.relPath.replace(/\\/g, "/");
    const slashIdx = norm.indexOf("/");
    const topFolder = slashIdx === -1 ? "" : norm.slice(0, slashIdx);
    const folderKey = topFolder || "(root)";
    const curFolder = folderMap.get(folderKey) ?? {
      relPath: topFolder,
      name: folderKey,
      bytes: 0,
      fileCount: 0,
    };
    curFolder.bytes += f.bytes;
    curFolder.fileCount += 1;
    folderMap.set(folderKey, curFolder);

    const cat = f.category || "other";
    const curCat = categoryMap.get(cat) ?? { bytes: 0, fileCount: 0 };
    curCat.bytes += f.bytes;
    curCat.fileCount += 1;
    categoryMap.set(cat, curCat);
  }

  const folders: StorageFolderStat[] = Array.from(folderMap.values())
    .sort((a, b) => b.bytes - a.bytes)
    .map((f) => ({
      ...f,
      sharePct: roundPct(f.bytes, totalBytes),
    }));

  const categories: StorageCategoryStat[] = Array.from(categoryMap.entries())
    .sort((a, b) => b[1].bytes - a[1].bytes)
    .map(([category, stat]) => ({
      category,
      bytes: stat.bytes,
      fileCount: stat.fileCount,
      sharePct: roundPct(stat.bytes, totalBytes),
    }));

  const largestFiles: StorageFileStat[] = [...walk.files]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 60)
    .map((f) => ({
      name: f.name,
      relPath: f.relPath,
      path: f.path,
      ext: f.ext,
      category: f.category,
      bytes: f.bytes,
      modified: f.modified,
    }));

  return {
    workspaceId,
    totalBytes,
    totalFiles: walk.files.length,
    totalFolders: walk.totalFolders,
    folders,
    categories,
    largestFiles,
  };
}

async function hashInBatches(
  workspaceId: string,
  relPaths: string[],
  maxBytes?: number
): Promise<Record<string, string>> {
  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const out: Record<string, string> = {};
  const BATCH = 1500;
  for (let i = 0; i < relPaths.length; i += BATCH) {
    const chunk = relPaths.slice(i, i + BATCH);
    const partial = await fsApi.hashFiles(
      workspaceId,
      chunk,
      maxBytes !== undefined ? { maxBytes } : undefined
    );
    Object.assign(out, partial);
  }
  return out;
}

export async function findWorkspaceDuplicates(
  workspaceId: string,
  minSizeBytes = 1024,
  includeIgnored = false
): Promise<DuplicateGroup[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) return [];

  const fsApi = sdk.createPluginFs(PLUGIN_ID);
  const walk = await fsApi.walkWorkspace(workspaceId, { includeIgnored });

  // Pass 1: bucket by exact file size
  const bySize = new Map<number, PluginWalkedFile[]>();
  for (const f of walk.files) {
    if (f.bytes < minSizeBytes) continue;
    const list = bySize.get(f.bytes);
    if (list) list.push(f);
    else bySize.set(f.bytes, [f]);
  }

  const sizeCandidates: PluginWalkedFile[] = [];
  for (const group of bySize.values()) {
    if (group.length >= 2) sizeCandidates.push(...group);
  }
  if (sizeCandidates.length === 0) return [];

  // Pass 2: fast 8 KiB prefix SHA-256 hash
  const prefixHashes = await hashInBatches(
    workspaceId,
    sizeCandidates.map((f) => f.relPath),
    8192
  );
  const byPrefix = new Map<string, PluginWalkedFile[]>();
  for (const f of sizeCandidates) {
    const h = prefixHashes[f.relPath];
    if (!h) continue;
    const key = `${f.bytes}:${h}`;
    const list = byPrefix.get(key);
    if (list) list.push(f);
    else byPrefix.set(key, [f]);
  }

  const fullCandidates: PluginWalkedFile[] = [];
  for (const group of byPrefix.values()) {
    if (group.length >= 2) fullCandidates.push(...group);
  }
  if (fullCandidates.length === 0) return [];

  // Pass 3: full-file SHA-256 hash
  const fullHashes = await hashInBatches(
    workspaceId,
    fullCandidates.map((f) => f.relPath)
  );
  const byFull = new Map<string, PluginWalkedFile[]>();
  for (const f of fullCandidates) {
    const h = fullHashes[f.relPath];
    if (!h) continue;
    const list = byFull.get(h);
    if (list) list.push(f);
    else byFull.set(h, [f]);
  }

  const groups: DuplicateGroup[] = [];
  for (const [hash, files] of byFull.entries()) {
    if (files.length < 2) continue;
    files.sort(
      (a, b) =>
        a.relPath.length - b.relPath.length ||
        a.relPath.localeCompare(b.relPath)
    );
    const sizeBytes = files[0].bytes;
    groups.push({
      hash,
      sizeBytes,
      wastedBytes: sizeBytes * (files.length - 1),
      files: files.map((f) => ({
        name: f.name,
        relPath: f.relPath,
        path: f.path,
        ext: f.ext,
        category: f.category,
        bytes: f.bytes,
        modifiedUnix: f.modifiedUnix,
        modified: f.modified,
      })),
    });
  }

  groups.sort((a, b) => b.wastedBytes - a.wastedBytes);
  return groups;
}
