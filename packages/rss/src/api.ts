import {
  generateId,
  getAtervesSdk,
  type PluginSearchHit,
} from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.rss";

export interface RssFeed {
  id: string;
  url: string;
  title: string;
  siteUrl: string;
  folder: string;
  lastFetchedAt: number;
  lastError: string;
  createdAt: number;
  unreadCount: number;
}

export interface RssItemMetaField {
  key: string;
  label: string;
  value: string;
}

export interface RssItemMeta {
  categories: string[];
  fields: RssItemMetaField[];
}

export interface RssItem {
  id: string;
  feedId: string;
  feedTitle: string;
  guid: string;
  title: string;
  url: string;
  author: string;
  summary: string;
  contentHtml: string;
  enclosureUrl: string;
  magnetUrl: string;
  meta: RssItemMeta;
  publishedAt: number;
  isRead: boolean;
  isStarred: boolean;
  createdAt: number;
}

interface ParsedFeed {
  title: string;
  siteUrl: string;
  items: Array<{
    guid: string;
    title: string;
    url: string;
    author: string;
    summary: string;
    contentHtml: string;
    enclosureUrl: string;
    meta: RssItemMeta;
    publishedAt: number;
  }>;
}

interface RssFeedRow extends Record<string, unknown> {
  id: string;
  url: string;
  title: string;
  site_url: string;
  folder: string;
  last_fetched_at: number;
  last_error: string;
  created_at: number;
  unread_count?: number;
}

interface RssItemRow extends Record<string, unknown> {
  id: string;
  feed_id: string;
  feed_title?: string;
  guid: string;
  title: string;
  url: string;
  author: string;
  summary: string;
  content_html: string;
  enclosure_url: string;
  meta_json?: string;
  published_at: number;
  is_read: number;
  is_starred: number;
  created_at: number;
}

let schemaReady: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function subscribeRssUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function notifyRssUpdated(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore subscriber error
    }
  }
  getAtervesSdk().events.emit("statusbar:refresh");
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
        CREATE TABLE IF NOT EXISTS rss_feeds (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL DEFAULT '',
          site_url TEXT NOT NULL DEFAULT '',
          folder TEXT NOT NULL DEFAULT '',
          last_fetched_at INTEGER NOT NULL DEFAULT 0,
          last_error TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        )
      `);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS rss_items (
          id TEXT PRIMARY KEY,
          feed_id TEXT NOT NULL,
          guid TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          url TEXT NOT NULL DEFAULT '',
          author TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          content_html TEXT NOT NULL DEFAULT '',
          enclosure_url TEXT NOT NULL DEFAULT '',
          meta_json TEXT NOT NULL DEFAULT '{}',
          published_at INTEGER NOT NULL DEFAULT 0,
          is_read INTEGER NOT NULL DEFAULT 0,
          is_starred INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          UNIQUE(feed_id, guid)
        )
      `);
      // Idempotent migration for existing databases created before meta_json existed.
      await db
        .execute(`ALTER TABLE rss_items ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'`)
        .catch(() => undefined);
      await db.execute(
        `CREATE INDEX IF NOT EXISTS idx_rss_items_feed_pub ON rss_items(feed_id, published_at DESC)`
      );
      await db.execute(
        `CREATE INDEX IF NOT EXISTS idx_rss_items_read_star ON rss_items(is_read, is_starred, published_at DESC)`
      );
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

function detectMagnet(url: string, enclosureUrl: string): string {
  if (url.trim().toLowerCase().startsWith("magnet:")) return url.trim();
  if (enclosureUrl.trim().toLowerCase().startsWith("magnet:")) {
    return enclosureUrl.trim();
  }
  return "";
}

function rowToFeed(row: RssFeedRow): RssFeed {
  return {
    id: String(row.id),
    url: String(row.url),
    title: String(row.title ?? ""),
    siteUrl: String(row.site_url ?? ""),
    folder: String(row.folder ?? ""),
    lastFetchedAt: Number(row.last_fetched_at ?? 0),
    lastError: String(row.last_error ?? ""),
    createdAt: Number(row.created_at ?? 0),
    unreadCount: Number(row.unread_count ?? 0),
  };
}

function parseMetaJson(raw: string | undefined | null): RssItemMeta {
  if (!raw || typeof raw !== "string") return { categories: [], fields: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<RssItemMeta>;
    const categories = Array.isArray(parsed?.categories)
      ? parsed.categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [];
    const fields = Array.isArray(parsed?.fields)
      ? parsed.fields.filter(
          (f): f is RssItemMetaField =>
            Boolean(f) &&
            typeof f.key === "string" &&
            typeof f.label === "string" &&
            typeof f.value === "string" &&
            f.value.trim().length > 0
        )
      : [];
    return { categories, fields };
  } catch {
    return { categories: [], fields: [] };
  }
}

function humanizeTagName(localName: string): string {
  const spaced = localName
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return localName;
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const SKIP_META_TAGS = new Set([
  "content:encoded",
  "dc:creator",
  "dc:date",
  "media:description",
  "itunes:summary",
]);

function extractItemMeta(parent: Element): RssItemMeta {
  const categories: string[] = [];
  const seenCats = new Set<string>();
  const fields: RssItemMetaField[] = [];
  const seenKeys = new Set<string>();

  for (const child of Array.from(parent.children)) {
    const local = (child.localName ?? child.tagName).toLowerCase();
    const fullName = child.tagName.toLowerCase();

    if (local === "category") {
      const val = (child.textContent ?? child.getAttribute("term") ?? "").trim();
      if (val && !seenCats.has(val.toLowerCase()) && categories.length < 16) {
        seenCats.add(val.toLowerCase());
        categories.push(val.slice(0, 80));
      }
      continue;
    }

    const isNamespaced = child.tagName.includes(":") || Boolean(child.prefix);
    if (!isNamespaced) continue;
    if (SKIP_META_TAGS.has(fullName)) continue;
    if (child.children.length > 0) continue;
    if (seenKeys.has(fullName)) continue;
    if (fields.length >= 20) continue;

    const val = (child.textContent ?? "").trim();
    if (!val) continue;

    seenKeys.add(fullName);
    fields.push({
      key: child.tagName,
      label: humanizeTagName(child.localName || child.tagName.split(":")[1] || child.tagName),
      value: val.slice(0, 200),
    });
  }

  return { categories, fields };
}

function rowToItem(row: RssItemRow): RssItem {
  const url = String(row.url ?? "");
  const enclosureUrl = String(row.enclosure_url ?? "");
  return {
    id: String(row.id),
    feedId: String(row.feed_id),
    feedTitle: String(row.feed_title ?? ""),
    guid: String(row.guid),
    title: String(row.title ?? ""),
    url,
    author: String(row.author ?? ""),
    summary: String(row.summary ?? ""),
    contentHtml: String(row.content_html ?? ""),
    enclosureUrl,
    magnetUrl: detectMagnet(url, enclosureUrl),
    meta: parseMetaJson(row.meta_json),
    publishedAt: Number(row.published_at ?? 0),
    isRead: Number(row.is_read ?? 0) === 1,
    isStarred: Number(row.is_starred ?? 0) === 1,
    createdAt: Number(row.created_at ?? 0),
  };
}

function safeResolveUrl(raw: string, base: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase().startsWith("magnet:")) return trimmed;
  try {
    return new URL(trimmed, base || undefined).toString();
  } catch {
    return trimmed;
  }
}

function parseTimestamp(raw: string | null | undefined): number {
  if (!raw) return 0;
  const ms = Date.parse(raw.trim());
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function stripTags(html: string): string {
  if (!html) return "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
  } catch {
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
}

function firstText(parent: Element, selectors: string[]): string {
  for (const sel of selectors) {
    try {
      const el = parent.querySelector(sel);
      if (el && el.textContent && el.textContent.trim()) {
        return el.textContent.trim();
      }
    } catch {
      // Ignore invalid selector errors in XML documents with unbound prefixes
    }
    // Handle namespaced tags like content:encoded or dc:creator via localName fallback
    if (sel.includes("\\:")) {
      const targetLocal = sel.split("\\:")[1].toLowerCase();
      for (const child of Array.from(parent.children)) {
        if (child.localName?.toLowerCase() === targetLocal && child.textContent?.trim()) {
          return child.textContent.trim();
        }
      }
    }
  }
  return "";
}

function extractXmlContent(el: Element | null): string {
  if (!el) return "";
  if (el.children.length > 0) {
    try {
      const serializer = new XMLSerializer();
      return Array.from(el.childNodes)
        .map((node) => serializer.serializeToString(node))
        .join("")
        .trim();
    } catch {
      // fall through to textContent
    }
  }
  return el.textContent?.trim() ?? "";
}

function parseXmlFeed(xmlText: string, baseUrl: string): ParsedFeed | null {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    return null;
  }

  // RSS 2.0 / RSS 1.0
  const channel = doc.querySelector("channel");
  if (channel) {
    const title = firstText(channel, ["title"]) || baseUrl;
    const siteUrl = safeResolveUrl(firstText(channel, ["link"]), baseUrl);
    const items = Array.from(doc.querySelectorAll("item")).map((item) => {
      const itemLink = safeResolveUrl(firstText(item, ["link"]), siteUrl || baseUrl);
      const enclosureEl = item.querySelector("enclosure");
      const enclosureUrl = enclosureEl
        ? safeResolveUrl(enclosureEl.getAttribute("url") ?? "", siteUrl || baseUrl)
        : "";
      const guid =
        firstText(item, ["guid"]) || itemLink || enclosureUrl || firstText(item, ["title"]);
      const contentHtml = firstText(item, [
        "content\\:encoded",
        "content",
        "description",
        "summary",
        "media\\:description",
        "itunes\\:summary",
      ]);
      const rawSummary = firstText(item, [
        "description",
        "summary",
        "content\\:encoded",
        "media\\:description",
        "itunes\\:summary",
      ]);
      const author = firstText(item, ["author", "dc\\:creator"]);
      const publishedAt =
        parseTimestamp(firstText(item, ["pubDate", "dc\\:date", "updated"])) ||
        Math.floor(Date.now() / 1000);
      return {
        guid: guid || generateId("item"),
        title: stripTags(firstText(item, ["title"])) || "(Untitled)",
        url: itemLink,
        author: stripTags(author),
        summary: stripTags(rawSummary).slice(0, 280),
        contentHtml,
        enclosureUrl,
        meta: extractItemMeta(item),
        publishedAt,
      };
    });
    return { title: stripTags(title), siteUrl, items };
  }

  // Atom
  const feedEl = doc.querySelector("feed");
  if (feedEl) {
    const title = firstText(feedEl, ["title"]) || baseUrl;
    const linkEl =
      feedEl.querySelector('link[rel="alternate"]') ??
      feedEl.querySelector("link:not([rel='self'])") ??
      feedEl.querySelector("link");
    const siteUrl = safeResolveUrl(linkEl?.getAttribute("href") ?? "", baseUrl);
    const items = Array.from(feedEl.querySelectorAll("entry")).map((entry) => {
      const altLink =
        entry.querySelector('link[rel="alternate"]') ??
        entry.querySelector("link:not([rel='enclosure'])") ??
        entry.querySelector("link");
      const itemLink = safeResolveUrl(altLink?.getAttribute("href") ?? "", siteUrl || baseUrl);
      const enclLink = entry.querySelector('link[rel="enclosure"]');
      const enclosureUrl = safeResolveUrl(
        enclLink?.getAttribute("href") ?? "",
        siteUrl || baseUrl
      );
      const guid =
        firstText(entry, ["id"]) || itemLink || enclosureUrl || firstText(entry, ["title"]);
      const contentEl = entry.querySelector("content");
      const summaryEl = entry.querySelector("summary");
      const contentHtml = extractXmlContent(contentEl) || extractXmlContent(summaryEl);
      const summary = stripTags(extractXmlContent(summaryEl) || contentHtml).slice(0, 280);
      const author = firstText(entry, ["author > name", "author"]);
      const publishedAt =
        parseTimestamp(firstText(entry, ["published", "updated"])) ||
        Math.floor(Date.now() / 1000);
      return {
        guid: guid || generateId("item"),
        title: stripTags(firstText(entry, ["title"])) || "(Untitled)",
        url: itemLink,
        author: stripTags(author),
        summary,
        contentHtml,
        enclosureUrl,
        meta: extractItemMeta(entry),
        publishedAt,
      };
    });
    return { title: stripTags(title), siteUrl, items };
  }

  return null;
}

function parseJsonFeed(text: string, baseUrl: string): ParsedFeed | null {
  try {
    const data = JSON.parse(text) as {
      version?: string;
      title?: string;
      home_page_url?: string;
      items?: Array<{
        id?: string;
        url?: string;
        external_url?: string;
        title?: string;
        content_html?: string;
        content_text?: string;
        summary?: string;
        date_published?: string;
        date_modified?: string;
        author?: { name?: string };
        authors?: Array<{ name?: string }>;
        attachments?: Array<{ url?: string }>;
      }>;
    };
    if (!data || typeof data.version !== "string" || !data.version.includes("jsonfeed.org")) {
      return null;
    }
    const siteUrl = safeResolveUrl(data.home_page_url ?? "", baseUrl);
    const items = (data.items ?? []).map((it) => {
      const url = safeResolveUrl(it.url ?? it.external_url ?? "", siteUrl || baseUrl);
      const enclosureUrl = safeResolveUrl(it.attachments?.[0]?.url ?? "", siteUrl || baseUrl);
      const contentHtml = it.content_html || it.content_text || it.summary || "";
      const summary = stripTags(it.summary || it.content_text || contentHtml).slice(0, 280);
      const author = it.authors?.[0]?.name ?? it.author?.name ?? "";
      return {
        guid: String(it.id || url || enclosureUrl || generateId("item")),
        title: stripTags(it.title ?? "") || "(Untitled)",
        url,
        author: stripTags(author),
        summary,
        contentHtml,
        enclosureUrl,
        meta: { categories: [], fields: [] },
        publishedAt:
          parseTimestamp(it.date_published || it.date_modified) ||
          Math.floor(Date.now() / 1000),
      };
    });
    return { title: String(data.title || baseUrl), siteUrl, items };
  } catch {
    return null;
  }
}

function discoverFeedUrlFromHtml(html: string, baseUrl: string): string | null {
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const links = Array.from(doc.querySelectorAll('link[rel~="alternate"]'));
    for (const link of links) {
      const type = (link.getAttribute("type") ?? "").toLowerCase();
      if (
        type.includes("application/rss+xml") ||
        type.includes("application/atom+xml") ||
        type.includes("application/feed+json") ||
        type.includes("text/xml")
      ) {
        const href = link.getAttribute("href");
        if (href) {
          return safeResolveUrl(href, baseUrl);
        }
      }
    }
  } catch {
    // ignore HTML parse errors
  }
  return null;
}

export function sanitizeHtml(rawHtml: string, baseUrl = ""): string {
  if (!rawHtml) return "";
  try {
    const doc = new DOMParser().parseFromString(rawHtml, "text/html");
    const forbidden = doc.querySelectorAll(
      "script, style, iframe, object, embed, form, input, button, textarea, select, link, meta, base"
    );
    forbidden.forEach((el) => el.remove());

    for (const el of Array.from(doc.body.querySelectorAll("*"))) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith("on") || name === "style" || name === "srcdoc") {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === "href" || name === "src") {
          const lower = val.toLowerCase();
          if (lower.startsWith("javascript:") || lower.startsWith("vbscript:") || lower.startsWith("data:text/html")) {
            el.removeAttribute(attr.name);
            continue;
          }
          if (baseUrl && !lower.startsWith("magnet:") && !lower.startsWith("#")) {
            el.setAttribute(attr.name, safeResolveUrl(val, baseUrl));
          }
        }
      }
      if (el.tagName.toLowerCase() === "a") {
        el.setAttribute("rel", "noopener noreferrer");
        el.setAttribute("target", "_blank");
      }
    }
    return doc.body.innerHTML;
  } catch {
    return "";
  }
}

export async function fetchAndParseFeed(rawUrl: string): Promise<{
  feedUrl: string;
  parsed: ParsedFeed;
}> {
  const sdk = getAtervesSdk();
  const normalized =
    rawUrl.trim().startsWith("http://") || rawUrl.trim().startsWith("https://")
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;

  const resp = await sdk.net.fetchText(PLUGIN_ID, normalized, { timeoutMs: 15_000 });
  if (resp.status >= 400) {
    throw new Error(`HTTP ${resp.status} while fetching feed`);
  }

  const trimmed = resp.body.trim();
  let parsed = parseJsonFeed(trimmed, resp.finalUrl) ?? parseXmlFeed(trimmed, resp.finalUrl);
  if (parsed) {
    return { feedUrl: resp.finalUrl || normalized, parsed };
  }

  // Attempt auto-discovery if target looks like an HTML page
  const discovered = discoverFeedUrlFromHtml(resp.body, resp.finalUrl || normalized);
  if (discovered && discovered !== normalized && discovered !== resp.finalUrl) {
    const feedResp = await sdk.net.fetchText(PLUGIN_ID, discovered, { timeoutMs: 15_000 });
    if (feedResp.status >= 400) {
      throw new Error(`HTTP ${feedResp.status} while fetching discovered feed`);
    }
    const feedTrimmed = feedResp.body.trim();
    parsed =
      parseJsonFeed(feedTrimmed, feedResp.finalUrl) ??
      parseXmlFeed(feedTrimmed, feedResp.finalUrl);
    if (parsed) {
      return { feedUrl: feedResp.finalUrl || discovered, parsed };
    }
  }

  throw new Error("Could not parse RSS 2.0, Atom, or JSON Feed from that URL.");
}

async function upsertFeedItems(feedId: string, parsed: ParsedFeed): Promise<number> {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  if (parsed.items.length === 0) return 0;

  let inserted = 0;
  for (const item of parsed.items.slice(0, 200)) {
    const metaJson = JSON.stringify(item.meta);
    const hasMeta = item.meta.categories.length > 0 || item.meta.fields.length > 0;
    const res = await db.execute(
      `INSERT OR IGNORE INTO rss_items (
        id, feed_id, guid, title, url, author, summary, content_html,
        enclosure_url, meta_json, published_at, is_read, is_starred, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, 0, ?12)`,
      [
        generateId("rssitem"),
        feedId,
        item.guid,
        item.title,
        item.url,
        item.author,
        item.summary,
        item.contentHtml,
        item.enclosureUrl,
        metaJson,
        item.publishedAt,
        now,
      ]
    );
    inserted += res.rowsAffected;
    if (res.rowsAffected === 0 && (item.contentHtml || item.summary || item.enclosureUrl || hasMeta)) {
      await db.execute(
        `UPDATE rss_items
         SET content_html = CASE WHEN content_html = '' THEN ?1 ELSE content_html END,
             summary = CASE WHEN summary = '' THEN ?2 ELSE summary END,
             enclosure_url = CASE WHEN enclosure_url = '' THEN ?3 ELSE enclosure_url END,
             meta_json = CASE WHEN meta_json = '' OR meta_json = '{}' THEN ?4 ELSE meta_json END
         WHERE feed_id = ?5 AND guid = ?6
           AND (
             (content_html = '' AND ?1 != '')
             OR (summary = '' AND ?2 != '')
             OR (enclosure_url = '' AND ?3 != '')
             OR ((meta_json = '' OR meta_json = '{}') AND ?7 = 1)
           )`,
        [
          item.contentHtml,
          item.summary,
          item.enclosureUrl,
          metaJson,
          feedId,
          item.guid,
          hasMeta ? 1 : 0,
        ]
      );
    }
  }
  return inserted;
}

export async function listFeeds(): Promise<RssFeed[]> {
  await ensureSchema();
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const rows = await getDb().query<RssFeedRow>(`
    SELECT
      f.*,
      COALESCE(SUM(CASE WHEN i.is_read = 0 THEN 1 ELSE 0 END), 0) AS unread_count
    FROM rss_feeds f
    LEFT JOIN rss_items i ON i.feed_id = f.id
    GROUP BY f.id
    ORDER BY f.folder ASC, LOWER(f.title) ASC
  `);
  return rows.map(rowToFeed);
}

export async function getTotalUnreadCount(): Promise<number> {
  await ensureSchema();
  if (!getAtervesSdk().runtime.isTauri()) return 0;
  const rows = await getDb().query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM rss_items WHERE is_read = 0`
  );
  return Number(rows[0]?.cnt ?? 0);
}

export async function addFeed(url: string, folder = ""): Promise<{ feedId: string; added: number }> {
  await ensureSchema();
  const { feedUrl, parsed } = await fetchAndParseFeed(url);
  const now = Math.floor(Date.now() / 1000);
  const db = getDb();

  const existing = await db.query<{ id: string }>(
    `SELECT id FROM rss_feeds WHERE url = ?1`,
    [feedUrl]
  );
  let feedId: string;
  if (existing.length > 0) {
    feedId = String(existing[0].id);
    await db.execute(
      `UPDATE rss_feeds SET title = ?1, site_url = ?2, folder = ?3, last_fetched_at = ?4, last_error = '' WHERE id = ?5`,
      [parsed.title, parsed.siteUrl, folder.trim(), now, feedId]
    );
  } else {
    feedId = generateId("rssfeed");
    await db.execute(
      `INSERT INTO rss_feeds (id, url, title, site_url, folder, last_fetched_at, last_error, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', ?6)`,
      [feedId, feedUrl, parsed.title, parsed.siteUrl, folder.trim(), now]
    );
  }
  const added = await upsertFeedItems(feedId, parsed);
  notifyRssUpdated();
  return { feedId, added };
}

export async function refreshFeed(feed: RssFeed): Promise<number> {
  await ensureSchema();
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  try {
    const { parsed } = await fetchAndParseFeed(feed.url);
    await db.execute(
      `UPDATE rss_feeds SET title = ?1, site_url = ?2, last_fetched_at = ?3, last_error = '' WHERE id = ?4`,
      [parsed.title || feed.title, parsed.siteUrl || feed.siteUrl, now, feed.id]
    );
    const added = await upsertFeedItems(feed.id, parsed);
    notifyRssUpdated();
    return added;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.execute(
      `UPDATE rss_feeds SET last_fetched_at = ?1, last_error = ?2 WHERE id = ?3`,
      [now, msg.slice(0, 300), feed.id]
    );
    notifyRssUpdated();
    throw err;
  }
}

export async function refreshAllFeeds(): Promise<{ added: number; errors: number }> {
  const feeds = await listFeeds();
  let added = 0;
  let errors = 0;
  for (const feed of feeds) {
    try {
      added += await refreshFeed(feed);
    } catch {
      errors += 1;
    }
  }
  return { added, errors };
}

export async function deleteFeed(feedId: string): Promise<void> {
  await ensureSchema();
  const db = getDb();
  await db.transaction([
    { sql: `DELETE FROM rss_items WHERE feed_id = ?1`, params: [feedId] },
    { sql: `DELETE FROM rss_feeds WHERE id = ?1`, params: [feedId] },
  ]);
  notifyRssUpdated();
}

export async function listItems(filter: {
  mode: "all" | "unread" | "starred" | "feed";
  feedId?: string;
  limit?: number;
}): Promise<RssItem[]> {
  await ensureSchema();
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const limit = filter.limit ?? 200;
  const where: string[] = [];
  const params: unknown[] = [];

  if (filter.mode === "unread") {
    where.push("i.is_read = 0");
  } else if (filter.mode === "starred") {
    where.push("i.is_starred = 1");
  } else if (filter.mode === "feed" && filter.feedId) {
    where.push("i.feed_id = ?1");
    params.push(filter.feedId);
  }

  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const limitIdx = params.length + 1;
  params.push(limit);

  const rows = await getDb().query<RssItemRow>(
    `SELECT i.*, f.title AS feed_title
     FROM rss_items i
     INNER JOIN rss_feeds f ON f.id = i.feed_id
     ${clause}
     ORDER BY i.published_at DESC, i.created_at DESC
     LIMIT ?${limitIdx}`,
    params
  );
  return rows.map(rowToItem);
}

export async function setItemRead(itemId: string, isRead: boolean): Promise<void> {
  await ensureSchema();
  await getDb().execute(`UPDATE rss_items SET is_read = ?1 WHERE id = ?2`, [
    isRead ? 1 : 0,
    itemId,
  ]);
  notifyRssUpdated();
}

export async function setItemStarred(itemId: string, isStarred: boolean): Promise<void> {
  await ensureSchema();
  await getDb().execute(`UPDATE rss_items SET is_starred = ?1 WHERE id = ?2`, [
    isStarred ? 1 : 0,
    itemId,
  ]);
  notifyRssUpdated();
}

export async function markAllRead(feedId?: string): Promise<void> {
  await ensureSchema();
  if (feedId) {
    await getDb().execute(`UPDATE rss_items SET is_read = 1 WHERE feed_id = ?1`, [feedId]);
  } else {
    await getDb().execute(`UPDATE rss_items SET is_read = 1 WHERE is_read = 0`);
  }
  notifyRssUpdated();
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function exportOpml(): Promise<boolean> {
  const sdk = getAtervesSdk();
  const feeds = await listFeeds();
  const byFolder = new Map<string, RssFeed[]>();
  for (const f of feeds) {
    const key = f.folder.trim();
    const list = byFolder.get(key) ?? [];
    list.push(f);
    byFolder.set(key, list);
  }

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<opml version="2.0">`,
    `  <head><title>Aterves RSS Subscriptions</title></head>`,
    `  <body>`,
  ];

  const writeOutline = (f: RssFeed, indent: string) => {
    lines.push(
      `${indent}<outline type="rss" text="${escapeXmlAttr(f.title || f.url)}" title="${escapeXmlAttr(f.title || f.url)}" xmlUrl="${escapeXmlAttr(f.url)}" htmlUrl="${escapeXmlAttr(f.siteUrl)}" />`
    );
  };

  for (const [folder, list] of byFolder.entries()) {
    if (!folder) {
      for (const f of list) writeOutline(f, "    ");
    } else {
      lines.push(`    <outline text="${escapeXmlAttr(folder)}" title="${escapeXmlAttr(folder)}">`);
      for (const f of list) writeOutline(f, "      ");
      lines.push(`    </outline>`);
    }
  }

  lines.push(`  </body>`, `</opml>`);
  const saved = await sdk.dialogs.saveTextFile(PLUGIN_ID, lines.join("\n"), {
    title: "Export RSS Subscriptions (OPML)",
    defaultName: "aterves-rss-subscriptions.opml",
    filters: [{ name: "OPML", extensions: ["opml", "xml"] }],
  });
  return Boolean(saved);
}

export async function importOpml(): Promise<{ imported: number; skipped: number } | null> {
  const sdk = getAtervesSdk();
  const file = await sdk.dialogs.openTextFile(PLUGIN_ID, {
    title: "Import RSS Subscriptions (OPML)",
    filters: [{ name: "OPML / XML", extensions: ["opml", "xml"] }],
  });
  if (!file) return null;

  await ensureSchema();
  const doc = new DOMParser().parseFromString(file.content, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("Invalid OPML XML file.");
  }

  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  let imported = 0;
  let skipped = 0;

  const outlines = Array.from(doc.querySelectorAll("outline[xmlUrl], outline[xmlurl]"));
  for (const el of outlines) {
    const xmlUrl = (el.getAttribute("xmlUrl") ?? el.getAttribute("xmlurl") ?? "").trim();
    if (!xmlUrl) continue;
    const title =
      (el.getAttribute("title") ?? el.getAttribute("text") ?? "").trim() || xmlUrl;
    const siteUrl = (el.getAttribute("htmlUrl") ?? el.getAttribute("htmlurl") ?? "").trim();
    const parent = el.parentElement;
    const folder =
      parent && parent.tagName.toLowerCase() === "outline"
        ? (parent.getAttribute("title") ?? parent.getAttribute("text") ?? "").trim()
        : "";

    const res = await db.execute(
      `INSERT OR IGNORE INTO rss_feeds (id, url, title, site_url, folder, last_fetched_at, last_error, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 0, '', ?6)`,
      [generateId("rssfeed"), xmlUrl, title, siteUrl, folder, now]
    );
    if (res.rowsAffected > 0) imported += 1;
    else skipped += 1;
  }

  notifyRssUpdated();
  return { imported, skipped };
}

export async function searchRssItems(query: string): Promise<PluginSearchHit[]> {
  await ensureSchema();
  if (!getAtervesSdk().runtime.isTauri()) return [];
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pattern = `%${q}%`;
  const rows = await getDb().query<RssItemRow>(
    `SELECT i.*, f.title AS feed_title
     FROM rss_items i
     INNER JOIN rss_feeds f ON f.id = i.feed_id
     WHERE LOWER(i.title) LIKE ?1 OR LOWER(i.summary) LIKE ?1 OR LOWER(f.title) LIKE ?1
     ORDER BY i.published_at DESC
     LIMIT 25`,
    [pattern]
  );
  return rows.map((row) => ({
    id: `rss:${row.id}`,
    pluginId: PLUGIN_ID,
    kindLabel: "RSS",
    title: String(row.title || "(Untitled)"),
    subtitle: String(row.feed_title || "RSS Feed"),
    snippet: String(row.summary || ""),
    score: String(row.title || "").toLowerCase().includes(q) ? 80 : 50,
    onOpen: () => getAtervesSdk().events.emit("rss:open-item", { itemId: String(row.id) }),
  }));
}
