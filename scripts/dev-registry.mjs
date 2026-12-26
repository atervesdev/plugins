#!/usr/bin/env node
/**
 * Local development HTTP server for testing the signed plugin registry inside Aterves dev.
 *
 * Automatically builds `dist/registry.json` pointing to `http://127.0.0.1:4177/packages`,
 * then serves `dist/registry.json` and `dist/packages/*.aterves-plugin`.
 *
 * Launch Aterves dev with:
 *   $env:ATERVES_PLUGIN_REGISTRY_URL = "http://127.0.0.1:4177/registry.json"
 *   bun run dev
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const distDir = path.join(repoRoot, "dist");
const port = Number(process.env.PORT || 4177);
const baseUrl = `http://127.0.0.1:${port}/packages`;

execFileSync(
  process.execPath,
  [path.join(__dirname, "build-registry.mjs"), "--base-url", baseUrl],
  { cwd: repoRoot, stdio: "inherit" }
);

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = null;
  let contentType = "application/octet-stream";

  if (urlPath === "/registry.json") {
    filePath = path.join(distDir, "registry.json");
    contentType = "application/json; charset=utf-8";
  } else if (urlPath.startsWith("/packages/")) {
    const fileName = path.basename(urlPath);
    filePath = path.join(distDir, "packages", fileName);
  }

  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }

  const body = fs.readFileSync(filePath);
  const etag = `"${crypto.createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag });
    res.end();
    return;
  }

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": body.length,
    ETag: etag,
    "Cache-Control": "no-cache",
  });
  res.end(body);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`\nAterves local plugin registry listening at http://127.0.0.1:${port}/registry.json`);
  console.log(`Set ATERVES_PLUGIN_REGISTRY_URL=http://127.0.0.1:${port}/registry.json before running \`bun run dev\`.`);
});
