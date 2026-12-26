# Aterves Official Plugins (`atervesdev/plugins`)

Independently versioned, Ed25519-signed plugins for [Aterves](https://github.com/atervesdev/aterves). Every plugin compiles into a standalone `.aterves-plugin` archive (`manifest.json`, `index.js`, `style.css`) that hot-installs and updates inside Aterves with **zero app restart**.

## Included Official Plugins (14 Total)

### Tier 1 — Pure Studio & Productivity (`apiVersion: 2`)

| Plugin ID | Name | Version | Starter | Permissions |
| :--- | :--- | :--- | :---: | :--- |
| `aterves.calculator` | Calculator | `1.0.0` | Yes | `storage:kv` |
| `aterves.compare` | Compare / Diff | `1.0.0` | No | `fs:workspace-read` |
| `aterves.devtools` | Dev Utility Belt | `1.0.0` | No | `storage:kv` |
| `aterves.expenses` | Expense Ledger | `1.0.0` | Yes | `storage:sqlite`, `storage:kv`, `dialogs:file-io` |
| `aterves.focus` | Focus Timer | `1.0.0` | Yes | `storage:sqlite`, `storage:kv` |
| `aterves.swatches` | Swatch Vault | `1.0.0` | No | `storage:sqlite` |
| `aterves.tasks` | Tasks / Kanban | `1.0.0` | Yes | `storage:sqlite`, `fs:workspace-read`, `fs:workspace-write` |

### Tier 2 — Workspace, Media & Developer Integrations (`apiVersion: 3`)

| Plugin ID | Name | Version | Starter | Permissions |
| :--- | :--- | :--- | :---: | :--- |
| `aterves.bookmarks` | Reference Bookmarks | `1.0.0` | No | `storage:sqlite`, `fs:workspace-write`, `net:fetch`, `shell:open-external` |
| `aterves.git` | Git Integration | `1.0.0` | Yes | `process:git`, `fs:workspace-read`, `fs:workspace-write`, `workspace:manage` |
| `aterves.media` | FFmpeg Media Studio | `1.0.0` | Yes | `process:ffmpeg` |
| `aterves.package-runner` | Package Runner | `1.0.0` | Yes | `process:pkg-managers`, `fs:workspace-read`, `shell:terminal` |
| `aterves.storage` | Storage & Duplicates | `1.0.0` | No | `fs:workspace-scan` |
| `aterves.waifu2x` | Waifu2x Enlarge | `1.0.0` | No | `process:waifu2x` |
| `aterves.youtube` | YouTube Embeds | `1.0.0` | No | `storage:sqlite`, `storage:kv`, `net:fetch`, `process:yt-dlp`, `shell:open-external` |

## Commands

```powershell
# 1. Install toolchain dependencies
bun install

# 2. Typecheck all 14 plugins & SDK v3 types
bun run typecheck

# 3. Generate Ed25519 signing keypair once (writes plugins-public.key + ../aterves/src-tauri/plugins-public.key)
bun run registry:keygen

# 4. Build all 14 plugins + signed registry.json
bun run build:all

# 5. Serve registry locally for instant testing inside Aterves dev
bun run dev:registry
```
