#!/usr/bin/env node
/**
 * Generate and Ed25519-sign `dist/registry.json` covering all built plugins in `dist/unpacked/*`
 * and `dist/packages/*.aterves-plugin`.
 *
 * Canonical payloads (must match `aterves/src-tauri/src/core/plugin_registry.rs`):
 *   Per-package:
 *     aterves-plugin-v1\n<id>\n<version>\n<apiVersion>\n<minAppVersion>\n<size>\n<sha256>
 *   Catalog:
 *     aterves-plugin-registry-v1\n<schemaVersion>\n<id>:<version>:<sha256>... (sorted by id)
 *
 * Usage:
 *   node scripts/build-registry.mjs [options]
 *     --base-url <url>     Base download URL for packages (default: https://github.com/atervesdev/plugins/releases/latest/download)
 *     --key <path>         Private key PEM path (default: $ATERVES_PLUGINS_SIGNING_KEY or ~/.aterves-release/plugins-private.pem)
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

const baseUrl = (
  getFlagValue("--base-url") ||
  "https://github.com/atervesdev/plugins/releases/latest/download"
).replace(/\/+$/, "");

const outPath = getFlagValue("--out") || path.join(distDir, "registry.json");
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
    path.join(os.homedir(), ".aterves-release", "plugins-private.pem");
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

if (!fs.existsSync(unpackedRoot)) {
  console.error("No built plugins found in dist/unpacked/. Run `bun run build:plugins` first.");
  process.exit(1);
}

const privateKey = loadPrivateKey();
const publicKey = loadEmbeddedPublicKey(pubKeyPath);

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
    homepage: manifest.homepage || `https://github.com/atervesdev/plugins/tree/main/packages/${manifest.id.replace(/^aterves\./, "")}`,
    description: manifest.description || "",
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
    starter: Boolean(manifest.starter),
    downloadUrl: `${baseUrl}/${archiveName}`,
    size,
    sha256,
    signature: sigBuf.toString("base64"),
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

const doc = {
  schemaVersion,
  generatedAt: new Date().toISOString(),
  registrySignature: regSigBuf.toString("base64"),
  plugins,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");

console.log(`Signed plugin registry generated & verified (${plugins.length} plugins)!\n`);
console.log(`  Registry : ${outPath}`);
console.log(`  Base URL : ${baseUrl}\n`);
console.log("Upload `registry.json` and all `dist/packages/*.aterves-plugin` files to your GitHub Release.");
