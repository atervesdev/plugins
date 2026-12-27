#!/usr/bin/env node
/**
 * Bundle every plugin in `packages/*` (excluding `sdk-types`) into:
 *   - `dist/unpacked/<id>/manifest.json`
 *   - `dist/unpacked/<id>/index.js`    (ESM, React/JSX externalized to `window.__ATERVES_SDK__`)
 *   - `dist/unpacked/<id>/style.css`   (Tailwind v4 utilities scoped to this plugin, no Preflight reset)
 *   - `dist/packages/<id>-<version>.aterves-plugin` (deterministic zip archive)
 *
 * Usage:
 *   node scripts/build-plugins.mjs [--only <folderName>]
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import JSZip from "jszip";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const packagesDir = path.join(repoRoot, "packages");
const distDir = path.join(repoRoot, "dist");
const unpackedRoot = path.join(distDir, "unpacked");
const archiveRoot = path.join(distDir, "packages");

const args = process.argv.slice(2);
const onlyIdx = args.indexOf("--only");
const onlyFilter = onlyIdx !== -1 ? args[onlyIdx + 1] : null;

const atervesSdkExternalPlugin = {
  name: "aterves-sdk-externals",
  setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({
      path: "react",
      namespace: "aterves-sdk",
    }));
    build.onResolve({ filter: /^react-dom$/ }, () => ({
      path: "react-dom",
      namespace: "aterves-sdk",
    }));
    build.onResolve({ filter: /^react\/jsx-(dev-)?runtime$/ }, () => ({
      path: "jsx-runtime",
      namespace: "aterves-sdk",
    }));
    build.onResolve({ filter: /^@aterves\/plugin-sdk$/ }, () => ({
      path: path.join(packagesDir, "sdk-types", "index.ts"),
    }));

    build.onLoad({ filter: /^react$/, namespace: "aterves-sdk" }, () => ({
      contents: `
        const R = window.__ATERVES_SDK__.React;
        export default R;
        export const {
          useState, useEffect, useCallback, useMemo, useRef, useReducer,
          useContext, useLayoutEffect, useId, useSyncExternalStore,
          useTransition, useDeferredValue, createContext, createElement,
          Fragment, memo, forwardRef, StrictMode, Suspense, startTransition,
          Children, cloneElement, isValidElement
        } = R;
      `,
      loader: "js",
    }));

    build.onLoad({ filter: /^react-dom$/, namespace: "aterves-sdk" }, () => ({
      contents: `
        const RD = window.__ATERVES_SDK__.ReactDOM;
        export default RD;
        export const { createPortal, flushSync } = RD;
      `,
      loader: "js",
    }));

    build.onLoad({ filter: /^jsx-runtime$/, namespace: "aterves-sdk" }, () => ({
      contents: `
        const J = window.__ATERVES_SDK__.jsxRuntime;
        export const jsx = J.jsx;
        export const jsxs = J.jsxs;
        export const jsxDEV = J.jsx;
        export const Fragment = J.Fragment;
      `,
      loader: "js",
    }));
  },
};

function findTailwindCliEntry() {
  const entry = path.join(repoRoot, "node_modules", "@tailwindcss", "cli", "dist", "index.mjs");
  return fs.existsSync(entry) ? entry : null;
}

function buildPluginCss(pkgDir, outCssPath) {
  const twEntry = findTailwindCliEntry();
  if (!twEntry) {
    throw new Error("@tailwindcss/cli not found in node_modules — run `bun install` first.");
  }
  const srcRel = path
    .relative(repoRoot, path.join(pkgDir, "src"))
    .replace(/\\/g, "/");
  const tempInput = path.join(distDir, `.tw-input-${path.basename(pkgDir)}.css`);
  const customCssPath = path.join(pkgDir, "src", "plugin.css");
  const customCss = fs.existsSync(customCssPath)
    ? `\n${fs.readFileSync(customCssPath, "utf8")}\n`
    : "";

  // Emit ONLY Tailwind v4 utilities referenced in this plugin's `src/` (no Preflight reset!).
  // Wrap in `@layer utilities` so plugin rules never outrank host responsive classes (`md:grid-cols-2`, `lg:flex-row`).
  const cssSource =
    `@layer theme, base, components, utilities;\n` +
    `@import "tailwindcss/theme.css" layer(theme) reference;\n` +
    `@import "tailwindcss/utilities.css" layer(utilities) source("../${srcRel}");\n` +
    customCss;

  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(tempInput, cssSource, "utf8");
  try {
    execFileSync(process.execPath, [twEntry, "-i", tempInput, "-o", outCssPath, "--minify"], {
      cwd: repoRoot,
      stdio: "pipe",
    });
  } finally {
    try {
      fs.unlinkSync(tempInput);
    } catch {
      // ignore cleanup error
    }
  }
}

async function createDeterministicArchive(unpackedDir, archivePath) {
  const zip = new JSZip();
  const files = fs.readdirSync(unpackedDir).sort();
  const fixedDate = new Date("2026-01-01T00:00:00.000Z");

  for (const name of files) {
    const full = path.join(unpackedDir, name);
    if (!fs.statSync(full).isFile()) continue;
    zip.file(name, fs.readFileSync(full), {
      date: fixedDate,
      compression: "DEFLATE",
      compressionOptions: { level: 9 },
    });
  }

  const buf = await zip.generateAsync({ type: "nodebuffer" });
  fs.mkdirSync(path.dirname(archivePath), { recursive: true });
  fs.writeFileSync(archivePath, buf);
  return buf.length;
}

async function main() {
  fs.mkdirSync(unpackedRoot, { recursive: true });
  fs.mkdirSync(archiveRoot, { recursive: true });

  const entries = fs
    .readdirSync(packagesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "sdk-types")
    .map((d) => d.name)
    .filter((name) => !onlyFilter || name === onlyFilter)
    .sort();

  if (entries.length === 0) {
    console.log("No plugin packages found to build.");
    return;
  }

  console.log(`Building ${entries.length} Aterves plugin(s)...\n`);

  for (const folder of entries) {
    const pkgDir = path.join(packagesDir, folder);
    const manifestPath = path.join(pkgDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      console.warn(`  skip ${folder} (no manifest.json)`);
      continue;
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const entrySrc = ["src/index.tsx", "src/index.ts"]
      .map((rel) => path.join(pkgDir, rel))
      .find((p) => fs.existsSync(p));
    if (!entrySrc) {
      throw new Error(`Missing src/index.ts(x) in packages/${folder}`);
    }

    const outDir = path.join(unpackedRoot, manifest.id);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    const outJsPath = path.join(outDir, manifest.entry || "index.js");
    await esbuild.build({
      entryPoints: [entrySrc],
      outfile: outJsPath,
      bundle: true,
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      jsx: "automatic",
      minify: true,
      sourcemap: false,
      plugins: [atervesSdkExternalPlugin],
      define: {
        "process.env.NODE_ENV": '"production"',
      },
    });

    const outCssPath = path.join(outDir, manifest.styles || "style.css");
    buildPluginCss(pkgDir, outCssPath);

    const emittedManifest = {
      ...manifest,
      entry: manifest.entry || "index.js",
      styles: manifest.styles || "style.css",
    };
    fs.writeFileSync(
      path.join(outDir, "manifest.json"),
      `${JSON.stringify(emittedManifest, null, 2)}\n`,
      "utf8"
    );

    const archiveName = `${manifest.id}-${manifest.version}.aterves-plugin`;
    const archivePath = path.join(archiveRoot, archiveName);
    const zipBytes = await createDeterministicArchive(outDir, archivePath);
    const jsKb = (fs.statSync(outJsPath).size / 1024).toFixed(1);
    const cssKb = (fs.statSync(outCssPath).size / 1024).toFixed(1);
    const zipKb = (zipBytes / 1024).toFixed(1);

    console.log(
      `  ✓ ${manifest.id.padEnd(22)} v${manifest.version.padEnd(8)}  js=${jsKb}KB  css=${cssKb}KB  archive=${zipKb}KB`
    );
  }

  console.log(`\nPackages written to: ${archiveRoot}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
