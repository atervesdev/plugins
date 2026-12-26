#!/usr/bin/env node
/**
 * Generate an isolated Ed25519 keypair for signing `atervesdev/plugins`
 * packages and `registry.json`.
 *
 * - Public key (raw 32 bytes, Base64) -> `plugins/plugins-public.key`
 *   AND synced to `../aterves/src-tauri/plugins-public.key` if present.
 * - Private key (PKCS#8 PEM)          -> `~/.aterves-release/plugins-private.pem` (NEVER commit)
 *
 * Usage:
 *   node scripts/keygen.mjs [--force] [--key-path <path>] [--pub-path <path>] [--no-sync-core]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const force = args.includes("--force");
const noSyncCore = args.includes("--no-sync-core");

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

const privateKeyPath =
  getFlagValue("--key-path") ||
  path.join(os.homedir(), ".aterves-release", "plugins-private.pem");
const publicKeyPath =
  getFlagValue("--pub-path") ||
  path.join(repoRoot, "plugins-public.key");

if (fs.existsSync(privateKeyPath) && !force) {
  console.error(
    `Refusing to overwrite existing plugin registry private key at:\n  ${privateKeyPath}\n\n` +
      `WARNING: Rotating this key breaks plugin registry verification for existing builds.\n` +
      `Pass --force only if you intentionally want to rotate keys.`
  );
  process.exit(1);
}

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const spkiDer = publicKey.export({ type: "spki", format: "der" });
if (spkiDer.length !== 44) {
  throw new Error(`Unexpected Ed25519 SPKI DER length: ${spkiDer.length}`);
}
const pubKeyBase64 = spkiDer.subarray(spkiDer.length - 32).toString("base64");
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });

fs.mkdirSync(path.dirname(privateKeyPath), { recursive: true });
fs.writeFileSync(privateKeyPath, privatePem, { mode: 0o600 });

fs.mkdirSync(path.dirname(publicKeyPath), { recursive: true });
fs.writeFileSync(publicKeyPath, `${pubKeyBase64}\n`, "utf8");

let coreSyncedPath = null;
if (!noSyncCore && !getFlagValue("--pub-path")) {
  const siblingCoreKey = path.resolve(repoRoot, "..", "aterves", "src-tauri", "plugins-public.key");
  if (fs.existsSync(path.dirname(siblingCoreKey))) {
    fs.writeFileSync(siblingCoreKey, `${pubKeyBase64}\n`, "utf8");
    coreSyncedPath = siblingCoreKey;
  }
}

console.log("Ed25519 plugin registry keypair generated successfully.\n");
console.log(`  Public key  (plugins repo): ${publicKeyPath}`);
if (coreSyncedPath) {
  console.log(`  Public key  (core synced) : ${coreSyncedPath}`);
}
console.log(`  Public key  (base64)      : ${pubKeyBase64}`);
console.log(`  Private key (KEEP SECRET) : ${privateKeyPath}\n`);
console.log("Next steps:");
console.log("  1. Back up the private key securely outside Git.");
console.log("  2. Run `bun run build:all` to build & sign all plugins + dist/registry.json.");
