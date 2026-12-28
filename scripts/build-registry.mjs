#!/usr/bin/env node
/**
 * Generate and Ed25519-sign `dist/registry.json` covering all built plugins in `dist/unpacked/*`
 * and `dist/packages/*.aterves-plugin`.
 *
 * Canonical payloads (must match `aterves/src-tauri/src/core/plugin_registry/verify.rs`):
 *   Per-package:
 *     aterves-plugin-v1\n<id>\n<version>\n<apiVersion>\n<minAppVersion>\n<size>\n<sha256>
 *   Catalog:
 *     aterves-plugin-registry-v1\n<schemaVersion>\n<id>:<version>:<sha256>... (sorted by id)
 *
 * Usage:
 *   node scripts/build-registry.mjs [options]
 *     --base-url <url>     Base download URL for packages (default: https://cdn.aterves.kurzagin.com/plugins/packages)
 *     --prev <path>        Previous registry.json path to compute update map diff (default: dist/registry.json if present)
 *     --key <path>         Private key PEM path (default: $ATERVES_PLUGINS_SIGNING_KEY or ~/.release-keys/plugins-private.pem)
 *     --pub-key <path>     Public key file to cross-verify against (default: plugins-public.key)
 *     --out <path>         Output path (default: dist/registry.json)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const packagesRoot = path.join(repoRoot, "packages");
const distDir = path.join(repoRoot, "dist");
const unpackedRoot = path.join(distDir, "unpacked");
const archiveRoot = path.join(distDir, "packages");

const args = process.argv.slice(2);
function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

const DEFAULT_BASE_URL = "https://cdn.aterves.kurzagin.com/plugins/packages";
const baseUrl = (getFlagValue("--base-url") || DEFAULT_BASE_URL).replace(/\/+$/, "");

const outPath = getFlagValue("--out") || path.join(distDir, "registry.json");
const prevPath = getFlagValue("--prev") || outPath;
const pubKeyPath = getFlagValue("--pub-key") || path.join(repoRoot, "plugins-public.key");

function loadPrivateKey() {
  const envVal = process.env.ATERVES_PLUGINS_SIGNING_KEY?.trim();
  if (envVal) {
    const pem = envVal.includes("BEGIN PRIVATE KEY")
      ? envVal
      : Buffer.from(envVal, "base64").toString("utf8");
    return crypto.createPrivateKey(pem);
  }
  const keyPath =
    getFlagValue("--key") ||
    path.join(os.homedir(), ".release-keys", "plugins-private.pem");
  if (!fs.existsSync(keyPath)) {
    console.error(
      `Plugin registry private signing key not found at:\n  ${keyPath}\n\n` +
        `Generate one first with: bun run registry:keygen`
    );
    process.exit(1);
  }
  return crypto.createPrivateKey(fs.readFileSync(keyPath, "utf8"));
}

function loadEmbeddedPublicKey(pubPath) {
  if (!fs.existsSync(pubPath)) {
    throw new Error(`Public key file not found at ${pubPath}`);
  }
  const line = fs
    .readFileSync(pubPath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#"));
  if (!line || line.startsWith("UNCONFIGURED")) {
    throw new Error(
      `Public key at ${pubPath} is not configured. Run \`bun run registry:keygen\` first.`
    );
  }
  const raw32 = Buffer.from(line, "base64");
  if (raw32.length !== 32) {
    throw new Error(`Expected 32-byte Ed25519 public key in ${pubPath}`);
  }
  const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
  return crypto.createPublicKey({
    key: Buffer.concat([spkiPrefix, raw32]),
    format: "der",
    type: "spki",
  });
}

function loadPreviousRegistry(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed?.plugins) ? parsed : null;
  } catch {
    return null;
  }
}

function loadPluginChangelog(pluginId) {
  const folder = pluginId.replace(/^aterves\./, "");
  const candidates = [
    path.join(packagesRoot, folder, "CHANGELOG.json"),
    path.join(packagesRoot, folder, "changelog.json"),
  ];
  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) return { updatedAt: "", changelog: [] };

  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  const rawEntries = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.changelog)
      ? parsed.changelog
      : [];

  const changelog = rawEntries
    .filter((entry) => entry && typeof entry.version === "string")
    .map((entry) => ({
      version: String(entry.version).trim(),
      date: typeof entry.date === "string" ? entry.date.trim() : "",
      added: Array.isArray(entry.added) ? entry.added.map(String) : [],
      changed: Array.isArray(entry.changed) ? entry.changed.map(String) : [],
      fixed: Array.isArray(entry.fixed) ? entry.fixed.map(String) : [],
    }));

  const updatedAt =
    typeof parsed?.updatedAt === "string" && parsed.updatedAt.trim()
      ? parsed.updatedAt.trim()
      : changelog[0]?.date
        ? `${changelog[0].date}T00:00:00.000Z`
        : "";

  return { updatedAt, changelog };
}

function computeChangesMap(prevDoc, nextPlugins) {
  if (!prevDoc) {
    return {
      added: nextPlugins.map((p) => p.id),
      updated: [],
      removed: [],
    };
  }
  const prevById = new Map(prevDoc.plugins.map((p) => [p.id, p]));
  const nextIds = new Set(nextPlugins.map((p) => p.id));

  const added = [];
  const updated = [];
  for (const p of nextPlugins) {
    const prev = prevById.get(p.id);
    if (!prev) {
      added.push(p.id);
    } else if (prev.version !== p.version || prev.sha256 !== p.sha256) {
      updated.push({ id: p.id, from: prev.version, to: p.version });
    }
  }

  const removed = prevDoc.plugins
    .filter((p) => !nextIds.has(p.id))
    .map((p) => p.id);

  return { added, updated, removed };
}

if (!fs.existsSync(unpackedRoot)) {
  console.error("No built plugins found in dist/unpacked/. Run `bun run build:plugins` first.");
  process.exit(1);
}

const privateKey = loadPrivateKey();
const publicKey = loadEmbeddedPublicKey(pubKeyPath);
const prevDoc = loadPreviousRegistry(prevPath);
const prevById = new Map((prevDoc?.plugins || []).map((p) => [p.id, p]));
const generatedAt = new Date().toISOString();

const pluginDirs = fs
  .readdirSync(unpackedRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const plugins = [];

for (const id of pluginDirs) {
  const manifestPath = path.join(unpackedRoot, id, "manifest.json");
  if (!fs.existsSync(manifestPath)) continue;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const archiveName = `${manifest.id}-${manifest.version}.aterves-plugin`;
  const archivePath = path.join(archiveRoot, archiveName);
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Missing built archive ${archivePath} — run \`bun run build:plugins\` first.`);
  }

  const archiveBytes = fs.readFileSync(archivePath);
  const size = archiveBytes.length;
  const sha256 = crypto.createHash("sha256").update(archiveBytes).digest("hex").toLowerCase();
  const minAppVersion = String(manifest.minAppVersion || "0.1.0-alpha.1").trim();
  const apiVersion = Number(manifest.apiVersion || 1);

  const canonicalPkg = [
    "aterves-plugin-v1",
    manifest.id.trim(),
    manifest.version.trim(),
    String(apiVersion),
    minAppVersion,
    String(size),
    sha256,
  ].join("\n");

  const sigBuf = crypto.sign(null, Buffer.from(canonicalPkg, "utf8"), privateKey);
  if (!crypto.verify(null, Buffer.from(canonicalPkg, "utf8"), publicKey, sigBuf)) {
    throw new Error(`Private key does NOT match public key in ${pubKeyPath}!`);
  }

  const { updatedAt: changelogUpdatedAt, changelog } = loadPluginChangelog(manifest.id);
  const prev = prevById.get(manifest.id);
  const unchanged = prev && prev.version === manifest.version && prev.sha256 === sha256;
  const updatedAt =
    changelogUpdatedAt || (unchanged && prev?.updatedAt ? prev.updatedAt : generatedAt);

  plugins.push({
    id: manifest.id,
    name: manifest.name,
    jpName: manifest.jpName || "",
    version: manifest.version,
    apiVersion,
    minAppVersion,
    category: manifest.category || "studio",
    icon: manifest.icon || null,
    author: manifest.author || "Aterves",
    license: manifest.license || "Apache-2.0",
    homepage:
      manifest.homepage ||
      `https://github.com/atervesdev/plugins/tree/main/packages/${manifest.id.replace(/^aterves\./, "")}`,
    description: manifest.description || "",
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
    starter: Boolean(manifest.starter),
    downloadUrl: `${baseUrl}/${archiveName}`,
    size,
    sha256,
    signature: sigBuf.toString("base64"),
    updatedAt,
    changelog,
  });
}

plugins.sort((a, b) => a.id.localeCompare(b.id));

const schemaVersion = 1;
const canonicalRegistry = [
  "aterves-plugin-registry-v1",
  String(schemaVersion),
  ...plugins.map((p) => `${p.id}:${p.version}:${p.sha256}`),
].join("\n");

const regSigBuf = crypto.sign(null, Buffer.from(canonicalRegistry, "utf8"), privateKey);
if (!crypto.verify(null, Buffer.from(canonicalRegistry, "utf8"), publicKey, regSigBuf)) {
  throw new Error("Registry catalog signature self-verification failed!");
}

const changes = computeChangesMap(prevDoc, plugins);

const doc = {
  schemaVersion,
  generatedAt,
  registrySignature: regSigBuf.toString("base64"),
  changes,
  plugins,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");

console.log(`Signed plugin registry generated & verified (${plugins.length} plugins)!\n`);
console.log(`  Registry : ${outPath}`);
console.log(`  Base URL : ${baseUrl}`);
console.log(
  `  Changes  : +${changes.added.length} added, ~${changes.updated.length} updated, -${changes.removed.length} removed\n`
);
console.log("Publish to Cloudflare R2 (cdn.aterves.kurzagin.com) with:");
console.log("  bun run registry:publish");
