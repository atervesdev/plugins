import {
  generateId,
  getAtervesSdk,
  type PluginSearchHit,
} from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.bookmarks";

export interface BookmarkItem {
  id: string;
  workspaceId: string;
  url: string;
  title: string;
  description: string;
  siteName: string;
  imageUrl: string;
  faviconUrl: string;
  category: string;
  tags: string[];
  note: string;
  snapshotMd: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkMetaFetch {
  url: string;
  title: string;
  description: string;
  siteName: string;
  imageUrl: string;
  faviconUrl: string;
  category: string;
  snapshotMd: string;
}

interface BookmarkRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  url: string;
  title: string;
  description: string;
  site_name: string;
  image_url: string;
  favicon_url: string;
  category: string;
  tags_json: string;
  note: string;
  snapshot_md: string;
  pinned: number;
  created_at: number;
  updated_at: number;
}

let schemaReady: Promise<void> | null = null;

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
        CREATE TABLE IF NOT EXISTS bookmarks (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          url TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          site_name TEXT NOT NULL DEFAULT '',
          image_url TEXT NOT NULL DEFAULT '',
          favicon_url TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'article',
          tags_json TEXT NOT NULL DEFAULT '[]',
          note TEXT NOT NULL DEFAULT '',
          snapshot_md TEXT NOT NULL DEFAULT '',
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      await db.execute(
        `CREATE INDEX IF NOT EXISTS idx_bookmarks_ws ON bookmarks(workspace_id, pinned DESC, updated_at DESC)`
      );
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

function rowToBookmark(row: BookmarkRow): BookmarkItem {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags_json || "[]");
    if (Array.isArray(parsed)) {
      tags = parsed.map((v) => String(v).trim()).filter(Boolean);
    }
  } catch {
    tags = [];
  }
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    url: String(row.url),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    siteName: String(row.site_name ?? ""),
    imageUrl: String(row.image_url ?? ""),
    faviconUrl: String(row.favicon_url ?? ""),
    category: String(row.category || "article"),
    tags,
    note: String(row.note ?? ""),
    snapshotMd: String(row.snapshot_md ?? ""),
    pinned: Number(row.pinned) !== 0,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

function resolveMaybeRelative(baseUrl: string, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return trimmed;
  }
}

function inferCategory(url: string, siteName: string, title: string): string {
  const hay = `${url} ${siteName} ${title}`.toLowerCase();
  if (
    hay.includes("github.com") ||
    hay.includes("gitlab.com") ||
    hay.includes("codeberg.org") ||
    hay.includes("bitbucket.org")
  ) {
    return "repo";
  }
  if (
    hay.includes("figma.com") ||
    hay.includes("dribbble.com") ||
    hay.includes("behance.net") ||
    hay.includes("awwwards.com") ||
    hay.includes("are.na") ||
    hay.includes("pinterest.")
  ) {
    return "design";
  }
  if (
    hay.includes("/docs") ||
    hay.includes("docs.") ||
    hay.includes("developer.mozilla.org") ||
    hay.includes("documentation") ||
    hay.includes("reference") ||
    hay.includes("api-reference")
  ) {
    return "docs";
  }
  if (
    hay.includes("medium.com") ||
    hay.includes("substack.com") ||
    hay.includes("dev.to") ||
    hay.includes("/blog") ||
    hay.includes("/post") ||
    hay.includes("/article")
  ) {
    return "article";
  }
  return "article";
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function htmlToMarkdown(doc: Document, baseUrl: string): string {
  const clone = (
    doc.querySelector("article") ??
    doc.querySelector("main") ??
    doc.body
  )?.cloneNode(true) as HTMLElement | null;
  if (!clone) return "";

  clone
    .querySelectorAll(
      "script, style, noscript, svg, nav, footer, aside, iframe, form, button, input, select, template"
    )
    .forEach((el) => el.remove());

  const blocks: string[] = [];
  const MAX_LEN = 24_000;
  let totalLen = 0;

  const pushBlock = (text: string) => {
    const t = text.trim();
    if (!t || totalLen >= MAX_LEN) return;
    blocks.push(t);
    totalLen += t.length + 2;
  };

  const inlineText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? "").replace(/\s+/g, " ");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === "br") return "\n";
    if (tag === "code") {
      const txt = cleanText(el.textContent ?? "");
      return txt ? `\`${txt}\`` : "";
    }
    if (tag === "a") {
      const label = cleanText(el.textContent ?? "");
      const href = el.getAttribute("href") ?? "";
      if (!label) return "";
      const abs = href ? resolveMaybeRelative(baseUrl, href) : "";
      if (abs && /^https?:\/\//i.test(abs)) {
        return `[${label}](${abs})`;
      }
      return label;
    }
    if (tag === "strong" || tag === "b") {
      const txt = cleanText(el.textContent ?? "");
      return txt ? `**${txt}**` : "";
    }
    if (tag === "em" || tag === "i") {
      const txt = cleanText(el.textContent ?? "");
      return txt ? `*${txt}*` : "";
    }
    let out = "";
    el.childNodes.forEach((child) => {
      out += inlineText(child);
    });
    return out;
  };

  const walk = (el: HTMLElement) => {
    if (totalLen >= MAX_LEN) return;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const txt = cleanText(el.textContent ?? "");
      if (txt) pushBlock(`${"#".repeat(level)} ${txt}`);
      return;
    }
    if (tag === "pre") {
      const code = (el.textContent ?? "").replace(/\r\n/g, "\n").trim();
      if (code) pushBlock(`\`\`\`\n${code.slice(0, 4000)}\n\`\`\``);
      return;
    }
    if (tag === "blockquote") {
      const txt = cleanText(inlineText(el));
      if (txt) pushBlock(`> ${txt}`);
      return;
    }
    if (tag === "ul" || tag === "ol") {
      const lines: string[] = [];
      let idx = 1;
      el.querySelectorAll(":scope > li").forEach((li) => {
        const txt = cleanText(inlineText(li));
        if (txt) {
          lines.push(tag === "ol" ? `${idx}. ${txt}` : `- ${txt}`);
          idx += 1;
        }
      });
      if (lines.length > 0) pushBlock(lines.join("\n"));
      return;
    }
    if (tag === "p") {
      const txt = cleanText(inlineText(el));
      if (txt) pushBlock(txt);
      return;
    }

    const childEls = Array.from(el.children) as HTMLElement[];
    if (childEls.length === 0) {
      const txt = cleanText(el.textContent ?? "");
      if (txt.length >= 24) pushBlock(txt);
      return;
    }
    for (const child of childEls) {
      walk(child);
      if (totalLen >= MAX_LEN) break;
    }
  };

  walk(clone);
  return blocks.join("\n\n").slice(0, MAX_LEN);
}

export async function fetchBookmarkMetadata(
  url: string,
  includeSnapshot = false
): Promise<BookmarkMetaFetch> {
  const sdk = getAtervesSdk();
  const res = await sdk.net.fetchText(PLUGIN_ID, url, { timeoutMs: 12000 });
  const finalUrl = res.finalUrl || url;
  const parsedUrl = new URL(finalUrl);
  const fallbackHost = parsedUrl.hostname.replace(/^www\./, "");

  const doc = new DOMParser().parseFromString(res.body, "text/html");

  const getMeta = (selectors: string[]): string => {
    for (const sel of selectors) {
      const el = doc.querySelector(sel);
      const val = el?.getAttribute("content")?.trim();
      if (val) return val;
    }
    return "";
  };

  const title =
    getMeta([
      'meta[property="og:title"]',
      'meta[name="twitter:title"]',
    ]) ||
    cleanText(doc.querySelector("title")?.textContent ?? "") ||
    fallbackHost;

  const description = getMeta([
    'meta[property="og:description"]',
    'meta[name="description"]',
    'meta[name="twitter:description"]',
  ]);

  const siteName =
    getMeta(['meta[property="og:site_name"]']) || fallbackHost;

  const rawImage = getMeta([
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
  ]);
  const imageUrl = resolveMaybeRelative(finalUrl, rawImage);

  const iconEl = doc.querySelector(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
  );
  const faviconUrl = resolveMaybeRelative(
    finalUrl,
    iconEl?.getAttribute("href") ?? "/favicon.ico"
  );

  const category = inferCategory(finalUrl, siteName, title);
  const snapshotMd = includeSnapshot ? htmlToMarkdown(doc, finalUrl) : "";

  return {
    url: finalUrl,
    title,
    description,
    siteName,
    imageUrl,
    faviconUrl,
    category,
    snapshotMd,
  };
}

export async function listBookmarks(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<BookmarkItem[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const db = getDb();
  const rows =
    scope === "all" || !workspaceId
      ? await db.query<BookmarkRow>(
          `SELECT * FROM bookmarks ORDER BY pinned DESC, updated_at DESC`
        )
      : await db.query<BookmarkRow>(
          `SELECT * FROM bookmarks WHERE workspace_id = ?1 ORDER BY pinned DESC, updated_at DESC`,
          [workspaceId]
        );
  return rows.map(rowToBookmark);
}

export async function createBookmark(input: {
  workspaceId: string;
  url: string;
  title?: string;
  description?: string;
  siteName?: string;
  imageUrl?: string;
  faviconUrl?: string;
  category?: string;
  tags?: string[];
  note?: string;
  snapshotMd?: string;
  pinned?: boolean;
}): Promise<BookmarkItem> {
  await ensureSchema();
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const id = `BM-${generateId("bm").slice(0, 8).toUpperCase()}`;

  let fallbackTitle = input.url;
  let fallbackSite = "";
  try {
    const parsed = new URL(input.url);
    fallbackSite = parsed.hostname.replace(/^www\./, "");
    fallbackTitle = fallbackSite;
  } catch {
    // ignore
  }

  const title = input.title?.trim() || fallbackTitle;
  const description = input.description?.trim() || "";
  const siteName = input.siteName?.trim() || fallbackSite;
  const imageUrl = input.imageUrl?.trim() || "";
  const faviconUrl = input.faviconUrl?.trim() || "";
  const category = input.category?.trim() || inferCategory(input.url, siteName, title);
  const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
  const note = input.note?.trim() || "";
  const snapshotMd = input.snapshotMd || "";
  const pinned = Boolean(input.pinned);

  await db.execute(
    `INSERT INTO bookmarks
      (id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`,
    [
      id,
      input.workspaceId,
      input.url,
      title,
      description,
      siteName,
      imageUrl,
      faviconUrl,
      category,
      JSON.stringify(tags),
      note,
      snapshotMd,
      pinned ? 1 : 0,
      now,
      now,
    ]
  );

  return {
    id,
    workspaceId: input.workspaceId,
    url: input.url,
    title,
    description,
    siteName,
    imageUrl,
    faviconUrl,
    category,
    tags,
    note,
    snapshotMd,
    pinned,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateBookmark(input: {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  note?: string;
  snapshotMd?: string;
  pinned?: boolean;
}): Promise<BookmarkItem> {
  await ensureSchema();
  const db = getDb();
  const existingRows = await db.query<BookmarkRow>(
    `SELECT * FROM bookmarks WHERE id = ?1`,
    [input.id]
  );
  if (existingRows.length === 0) {
    throw new Error(`Bookmark not found: ${input.id}`);
  }
  const cur = rowToBookmark(existingRows[0]);
  const now = Math.floor(Date.now() / 1000);
  const next: BookmarkItem = {
    ...cur,
    title: input.title !== undefined ? input.title : cur.title,
    description: input.description !== undefined ? input.description : cur.description,
    category: input.category !== undefined ? input.category : cur.category,
    tags: input.tags !== undefined ? input.tags : cur.tags,
    note: input.note !== undefined ? input.note : cur.note,
    snapshotMd: input.snapshotMd !== undefined ? input.snapshotMd : cur.snapshotMd,
    pinned: input.pinned !== undefined ? input.pinned : cur.pinned,
    updatedAt: now,
  };

  await db.execute(
    `UPDATE bookmarks
       SET title = ?2, description = ?3, category = ?4, tags_json = ?5, note = ?6, snapshot_md = ?7, pinned = ?8, updated_at = ?9
     WHERE id = ?1`,
    [
      next.id,
      next.title,
      next.description,
      next.category,
      JSON.stringify(next.tags),
      next.note,
      next.snapshotMd,
      next.pinned ? 1 : 0,
      next.updatedAt,
    ]
  );
  return next;
}

export async function deleteBookmark(id: string): Promise<void> {
  await ensureSchema();
  await getDb().execute(`DELETE FROM bookmarks WHERE id = ?1`, [id]);
}

function slugifyFilename(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || "bookmark-clipping";
}

export async function exportBookmarkSnapshot(
  id: string,
  workspaceId: string
): Promise<string> {
  await ensureSchema();
  const rows = await getDb().query<BookmarkRow>(
    `SELECT * FROM bookmarks WHERE id = ?1`,
    [id]
  );
  if (rows.length === 0) {
    throw new Error(`Bookmark not found: ${id}`);
  }
  const bm = rowToBookmark(rows[0]);
  const savedIso = new Date((bm.createdAt || Date.now() / 1000) * 1000).toISOString();
  const safeTitle = bm.title.replace(/"/g, '\\"');
  const tagsYaml = bm.tags.length > 0 ? `[${bm.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(", ")}]` : "[]";

  const sections: string[] = [
    "---",
    `title: "${safeTitle}"`,
    `url: "${bm.url}"`,
    `site: "${bm.siteName.replace(/"/g, '\\"')}"`,
    `category: "${bm.category}"`,
    `tags: ${tagsYaml}`,
    `savedAt: "${savedIso}"`,
    "---",
    "",
    `# ${bm.title}`,
    "",
    `Source: [${bm.url}](${bm.url})`,
  ];

  if (bm.description) {
    sections.push("", `> ${bm.description}`);
  }
  if (bm.note.trim()) {
    sections.push("", "## Studio Note", "", bm.note.trim());
  }
  if (bm.snapshotMd.trim()) {
    sections.push("", "## Clipped Content", "", bm.snapshotMd.trim());
  }

  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  const res = await fsApi.writeUniqueText(
    workspaceId,
    `${slugifyFilename(bm.title)}.md`,
    `${sections.join("\n")}\n`,
    { relDir: "", fallbackStem: "bookmark" }
  );
  return res.fullPath;
}

export async function searchBookmarks(
  query: string,
  opts: { activeWorkspaceId: string; scopeAll: boolean }
): Promise<PluginSearchHit[]> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) return [];
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const items = await listBookmarks(
    opts.activeWorkspaceId,
    opts.scopeAll ? "all" : "workspace"
  );
  const hits: PluginSearchHit[] = [];
  for (const bm of items) {
    const titleHit = bm.title.toLowerCase().includes(trimmed);
    const urlHit = bm.url.toLowerCase().includes(trimmed);
    const noteHit = bm.note.toLowerCase().includes(trimmed);
    const descHit = bm.description.toLowerCase().includes(trimmed);
    const tagHit = bm.tags.some((t) => t.toLowerCase().includes(trimmed));
    if (!titleHit && !urlHit && !noteHit && !descHit && !tagHit) continue;
    hits.push({
      id: `bookmark:${bm.id}`,
      pluginId: PLUGIN_ID,
      kindLabel: "BOOKMARK",
      title: bm.title || bm.url,
      subtitle: bm.siteName || bm.category,
      snippet: bm.note || bm.description || bm.url,
      score: titleHit ? 92 : tagHit ? 82 : 70,
      tags: bm.tags,
    });
    if (hits.length >= 25) break;
  }
  return hits;
}
