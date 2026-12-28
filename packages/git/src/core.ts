import {
  getAtervesSdk,
  type PluginProcessCwd,
  type PluginProcessExecResult,
} from "@aterves/plugin-sdk";
import { EMPTY_GIT_STATUS, PLUGIN_ID, type GitStatusDto, type GitSyncState } from "./types";

export function emptyStatus(gitAvailable: boolean): GitStatusDto {
  return { ...EMPTY_GIT_STATUS, gitAvailable };
}

export function joinRel(base: string, child: string): string {
  const b = base.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const c = child.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!b) return c;
  if (!c) return b;
  return `${b}/${c}`;
}

export function computeSyncState(
  hasRemote: boolean,
  upstream: string,
  ahead: number,
  behind: number
): GitSyncState {
  if (!hasRemote) return "no_remote";
  if (!upstream) return "no_upstream";
  if (ahead > 0 && behind > 0) return "diverged";
  if (ahead > 0) return "ahead";
  if (behind > 0) return "behind";
  return "synced";
}

export function repoCwd(workspaceId: string, relDir?: string): PluginProcessCwd {
  return {
    mode: "workspace",
    workspaceId,
    relDir: relDir || "",
    enclosingMarker: ".git",
  };
}

export function dirCwd(workspaceId: string, relDir?: string): PluginProcessCwd {
  return {
    mode: "workspace",
    workspaceId,
    relDir: relDir || "",
  };
}

export async function runGit(
  args: string[],
  cwd?: PluginProcessCwd
): Promise<PluginProcessExecResult> {
  return getAtervesSdk().process.exec(PLUGIN_ID, "git", args, cwd);
}

export function extractRepoNameFromUrl(url: string): string {
  const trimmed = url.trim().replace(/[\\/]+$/, "");
  if (!trimmed) throw new Error("Repository URL cannot be empty");
  const validScheme =
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("ssh://") ||
    trimmed.startsWith("git://") ||
    trimmed.startsWith("git@");
  if (!validScheme) {
    throw new Error(
      "URL must start with https://, http://, ssh://, git://, or git@"
    );
  }
  const after = trimmed.split(/[/:]/).pop()?.trim() ?? "";
  const noGit = after.endsWith(".git") ? after.slice(0, -4) : after;
  const sanitized = noGit
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  if (!sanitized) throw new Error("Could not infer repository folder name");
  return sanitized;
}
