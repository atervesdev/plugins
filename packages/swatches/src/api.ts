import { generateId, getAtervesSdk } from "@aterves/plugin-sdk";

const PLUGIN_ID = "aterves.swatches";
const sdk = getAtervesSdk();
const db = sdk.createPluginDb(PLUGIN_ID);

export interface ColorSwatchEntry {
  hex: string;
  name: string;
}

export interface ColorPalette {
  id: string;
  workspaceId: string;
  name: string;
  sourceFile: string;
  swatches: ColorSwatchEntry[];
  note: string;
  createdAt: number;
  updatedAt: number;
}

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!sdk.runtime.isTauri()) return Promise.resolve();
  if (!schemaReady) {
    schemaReady = db
      .transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS color_palettes (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL DEFAULT '',
            source_file TEXT NOT NULL DEFAULT '',
            swatches_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_color_palettes_ws ON color_palettes(workspace_id)`,
        },
      ])
      .then(() => undefined);
  }
  return schemaReady;
}

function parseSwatches(raw: unknown): ColorSwatchEntry[] {
  if (typeof raw !== "string") return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function rowToPalette(row: Record<string, unknown>): ColorPalette {
  return {
    id: String(row.id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    name: String(row.name ?? ""),
    sourceFile: String(row.source_file ?? ""),
    swatches: parseSwatches(row.swatches_json),
    note: String(row.note ?? ""),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export async function listColorPalettes(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<ColorPalette[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const ws = (workspaceId ?? "").trim();
  const rows =
    scope === "workspace" && ws
      ? await db.query(
          `SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
           FROM color_palettes WHERE workspace_id = ?1 OR workspace_id = '' ORDER BY updated_at DESC`,
          [ws]
        )
      : await db.query(
          `SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
           FROM color_palettes ORDER BY updated_at DESC`
        );
  return rows.map(rowToPalette);
}

export async function createColorPalette(input: {
  workspaceId: string;
  name: string;
  sourceFile?: string;
  swatches: ColorSwatchEntry[];
  note?: string;
}): Promise<ColorPalette> {
  await ensureSchema();
  const now = Math.floor(Date.now() / 1000);
  const palette: ColorPalette = {
    id: generateId("pal"),
    workspaceId: input.workspaceId,
    name: input.name.trim() || "Untitled Palette",
    sourceFile: (input.sourceFile ?? "").trim(),
    swatches: input.swatches,
    note: (input.note ?? "").trim(),
    createdAt: now,
    updatedAt: now,
  };
  await db.execute(
    `INSERT INTO color_palettes (id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    [
      palette.id,
      palette.workspaceId,
      palette.name,
      palette.sourceFile,
      JSON.stringify(palette.swatches),
      palette.note,
      palette.createdAt,
      palette.updatedAt,
    ]
  );
  sdk.events.emit("swatches:changed", { workspaceId: palette.workspaceId });
  return palette;
}

export async function updateColorPalette(input: {
  id: string;
  name?: string;
  swatches?: ColorSwatchEntry[];
  note?: string;
}): Promise<ColorPalette> {
  await ensureSchema();
  const rows = await db.query(
    `SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
     FROM color_palettes WHERE id = ?1`,
    [input.id]
  );
  if (rows.length === 0) throw new Error("Color palette not found");
  const cur = rowToPalette(rows[0]);
  const next: ColorPalette = {
    ...cur,
    name: input.name !== undefined ? input.name.trim() || cur.name : cur.name,
    swatches: input.swatches !== undefined ? input.swatches : cur.swatches,
    note: input.note !== undefined ? input.note : cur.note,
    updatedAt: Math.floor(Date.now() / 1000),
  };
  await db.execute(
    `UPDATE color_palettes SET name = ?1, swatches_json = ?2, note = ?3, updated_at = ?4 WHERE id = ?5`,
    [next.name, JSON.stringify(next.swatches), next.note, next.updatedAt, next.id]
  );
  return next;
}

export async function deleteColorPalette(id: string): Promise<void> {
  await ensureSchema();
  await db.execute(`DELETE FROM color_palettes WHERE id = ?1`, [id]);
}

export async function rewriteMovedSourceFile(payload: {
  oldWorkspaceId: string;
  oldRelPath: string;
  newRelPath: string;
  oldAbsPath: string;
  newAbsPath: string;
}): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  const oldFwd = payload.oldAbsPath.replace(/\\/g, "/");
  await db.execute(
    `UPDATE color_palettes SET source_file = ?1 WHERE workspace_id = ?2 AND source_file = ?3`,
    [payload.newRelPath, payload.oldWorkspaceId, payload.oldRelPath]
  );
  await db.execute(
    `UPDATE color_palettes SET source_file = ?1 WHERE source_file = ?2 OR source_file = ?3`,
    [payload.newAbsPath, payload.oldAbsPath, oldFwd]
  );
}

// Color math utilities: HEX -> RGB -> OKLCH & WCAG Contrast
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function wcagContrast(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

export function hexToOklch(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bk = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${C < 0.0005 ? 0 : Math.round(H)})`;
}

export function formatRgb(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}
