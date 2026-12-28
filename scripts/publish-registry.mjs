#!/usr/bin/env node
/**
 * One-command Aterves plugin registry publish pipeline (no wrangler, no extra npm deps):
 *   1. (Optional) Build all plugins (`bun run build:plugins`)
 *   2. Fetch live `registry.json` from Cloudflare R2 to compute the Update Map diff
 *   3. Generate & Ed25519-sign `dist/registry.json` (with per-plugin changelog + `changes` map)
 *   4. Upload only new/changed `.aterves-plugin` archives (or all with `--all`) + `registry.json` to R2
 *
 * Usage:
 *   bun run registry:publish [options]
 *     --skip-build          Reuse already-built archives in dist/packages/
 *     --skip-upload         Dry-run: build & sign locally without uploading to R2
 *     --all                 Force re-upload of every .aterves-plugin archive
 *     --base-url <url>      Override CDN package base URL (default: https://cdn.aterves.kurzagin.com/plugins/packages)
 *
 * Env vars (auto-loaded from `plugins/.env.release` or `../aterves/.env.release`):
 *   R2_ACCOUNT_ID          Cloudflare account ID (or set R2_ENDPOINT directly)
 *   R2_ENDPOINT            Optional override (default: https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
 *   R2_BUCKET              R2 bucket name bound to cdn.aterves.kurzagin.com
 *   R2_ACCESS_KEY_ID       R2 S3 API Access Key ID
 *   R2_SECRET_ACCESS_KEY   R2 S3 API Secret Access Key
 *   ATERVES_PLUGINS_SIGNING_KEY Optional (falls back to ~/.release-keys/plugins-private.pem)
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const distDir = path.join(repoRoot, "dist");
const archiveRoot = path.join(distDir, "packages");
const registryOutPath = path.join(distDir, "registry.json");
const historyOutPath = path.join(distDir, "history.json");
const prevLivePath = path.join(distDir, ".prev-live-registry.json");

const CDN_PLUGINS_BASE = "https://cdn.aterves.kurzagin.com/plugins";

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(repoRoot, ".env.release"));
loadEnvFile(path.resolve(repoRoot, "..", "aterves", ".env.release"));

const skipBuild = hasFlag("--skip-build");
const skipUpload = hasFlag("--skip-upload");
const uploadAll = hasFlag("--all");
const baseUrl = (getFlagValue("--base-url") || `${CDN_PLUGINS_BASE}/packages`).replace(/\/+$/, "");

function run(cmd, cmdArgs, cwd = repoRoot) {
  execFileSync(cmd, cmdArgs, { stdio: "inherit", cwd, shell: process.platform === "win32" });
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function encodeR2Key(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function uploadToR2({ key, filePath, contentType, cacheControl }) {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const endpoint = (
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")
  ).replace(/\/+$/, "");
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  const missing = [];
  if (!endpoint) missing.push("R2_ACCOUNT_ID (or R2_ENDPOINT)");
  if (!bucket) missing.push("R2_BUCKET");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (missing.length > 0) {
    throw new Error(
      `Missing R2 env vars: ${missing.join(", ")}\n` +
        `Add them to plugins/.env.release or aterves/.env.release.`
    );
  }

  const body = fs.readFileSync(filePath);
  const payloadHash = sha256Hex(body);
  const region = "auto";
  const service = "s3";

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const url = new URL(`${endpoint}/${bucket}/${encodeR2Key(key)}`);
  const headersToSign = {
    "cache-control": cacheControl,
    "content-type": contentType,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k]}\n`)
    .join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    "PUT",
    url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const resp = await fetch(url, {
    method: "PUT",
    headers: {
      "Cache-Control": cacheControl,
      "Content-Type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`R2 PUT ${key} failed (${resp.status} ${resp.statusText}): ${errText}`);
  }
  console.log(`  uploaded ${CDN_PLUGINS_BASE}/${key.replace(/^plugins\//, "")} (${(body.length / 1024).toFixed(1)} KB)`);
}

async function fetchLiveRegistry() {
  try {
    const resp = await fetch(`${CDN_PLUGINS_BASE}/registry.json`, {
      headers: { "Cache-Control": "no-cache" },
    });
    if (!resp.ok) return null;
    const doc = await resp.json();
    if (!Array.isArray(doc?.plugins)) return null;
    return doc;
  } catch {
    return null;
  }
}

async function fetchLiveHistory() {
  try {
    const resp = await fetch(`${CDN_PLUGINS_BASE}/history.json`, {
      headers: { "Cache-Control": "no-cache" },
    });
    if (!resp.ok) return null;
    const doc = await resp.json();
    if (!doc || typeof doc.plugins !== "object") return null;
    return doc;
  } catch {
    return null;
  }
}

function mergeHistoryDocument(liveHistory, nextDoc) {
  const plugins = {};
  if (liveHistory?.plugins && typeof liveHistory.plugins === "object") {
    for (const [id, list] of Object.entries(liveHistory.plugins)) {
      if (Array.isArray(list)) plugins[id] = [...list];
    }
  }

  for (const entry of nextDoc.plugins) {
    const existing = plugins[entry.id] || [];
    const matchingLog = Array.isArray(entry.changelog)
      ? entry.changelog.find((c) => c.version === entry.version) || null
      : null;

    const record = {
      version: entry.version,
      date: entry.updatedAt || nextDoc.generatedAt,
      apiVersion: entry.apiVersion,
      minAppVersion: entry.minAppVersion || "",
      downloadUrl: entry.downloadUrl,
      size: entry.size,
      sha256: entry.sha256,
      changelog: matchingLog,
    };

    const idx = existing.findIndex((item) => item.version === entry.version);
    if (idx >= 0) {
      existing[idx] = record;
    } else {
      existing.unshift(record);
    }
    plugins[entry.id] = existing;
  }

  return {
    schemaVersion: 1,
    generatedAt: nextDoc.generatedAt,
    plugins,
  };
}

async function main() {
  if (!skipBuild) {
    console.log("\n[1/4] Building all plugins...");
    run("node", ["scripts/build-plugins.mjs"]);
  } else {
    console.log("\n[1/4] Skipping plugin build (--skip-build)");
  }

  console.log("\n[2/4] Fetching live plugin registry from CDN for Update Map diff...");
  const liveDoc = await fetchLiveRegistry();
  fs.mkdirSync(distDir, { recursive: true });
  if (liveDoc) {
    fs.writeFileSync(prevLivePath, JSON.stringify(liveDoc, null, 2), "utf8");
    console.log(`  found live registry (${liveDoc.plugins.length} plugins, generated ${liveDoc.generatedAt || "unknown"})`);
  } else {
    if (fs.existsSync(prevLivePath)) fs.unlinkSync(prevLivePath);
    console.log("  no live registry found yet (initial R2 publish)");
  }

  console.log("\n[3/4] Generating & Ed25519-signing registry.json...");
  const regArgs = ["scripts/build-registry.mjs", "--base-url", baseUrl, "--out", registryOutPath];
  if (liveDoc) regArgs.push("--prev", prevLivePath);
  run("node", regArgs);

  const nextDoc = JSON.parse(fs.readFileSync(registryOutPath, "utf8"));
  const liveById = new Map((liveDoc?.plugins || []).map((p) => [p.id, p]));

  const liveHistory = await fetchLiveHistory();
  const nextHistory = mergeHistoryDocument(liveHistory, nextDoc);
  fs.writeFileSync(historyOutPath, `${JSON.stringify(nextHistory, null, 2)}\n`, "utf8");
  console.log(`  wrote ${path.relative(repoRoot, historyOutPath)} (${Object.keys(nextHistory.plugins).length} plugins)`);

  if (!skipUpload) {
    console.log("\n[4/4] Uploading to Cloudflare R2...");
    let uploadedCount = 0;
    for (const entry of nextDoc.plugins) {
      const prev = liveById.get(entry.id);
      const changed =
        uploadAll ||
        !prev ||
        prev.version !== entry.version ||
        prev.sha256 !== entry.sha256 ||
        prev.downloadUrl !== entry.downloadUrl;
      if (!changed) continue;

      const archiveName = `${entry.id}-${entry.version}.aterves-plugin`;
      const archivePath = path.join(archiveRoot, archiveName);
      await uploadToR2({
        key: `plugins/packages/${archiveName}`,
        filePath: archivePath,
        contentType: "application/zip",
        cacheControl: "public, max-age=31536000, immutable",
      });
      uploadedCount += 1;
    }

    if (uploadedCount === 0) {
      console.log("  no plugin archives changed — uploading updated registry.json only");
    }

    await uploadToR2({
      key: "plugins/registry.json",
      filePath: registryOutPath,
      contentType: "application/json",
      cacheControl: "public, max-age=60",
    });

    await uploadToR2({
      key: "plugins/history.json",
      filePath: historyOutPath,
      contentType: "application/json",
      cacheControl: "public, max-age=300",
    });
  } else {
    console.log("\n[4/4] Skipping R2 upload (--skip-upload)");
  }

  if (fs.existsSync(prevLivePath)) fs.unlinkSync(prevLivePath);
  console.log(`\nPlugin registry publish complete (${nextDoc.plugins.length} plugins).`);
}

main().catch((err) => {
  console.error(`\nPlugin registry publish failed: ${err.message}`);
  process.exit(1);
});
