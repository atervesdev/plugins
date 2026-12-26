import { getAtervesSdk, type ExplorerFileBadge } from "@aterves/plugin-sdk";
import {
  EMPTY_GIT_STATUS,
  PLUGIN_ID,
  getGitStatus,
  gitCheckRemote,
  gitPush,
  type GitStatusDto,
} from "./api";

export interface GitStoreState {
  workspaceId: string;
  relDir: string;
  status: GitStatusDto;
  loading: boolean;
}

let state: GitStoreState = {
  workspaceId: "",
  relDir: "",
  status: EMPTY_GIT_STATUS,
  loading: false,
};

const listeners = new Set<() => void>();
let debounceTimer: number | null = null;
let requestSeq = 0;

function emitChange() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  getAtervesSdk().events.emit("statusbar:refresh");
}

export function subscribeGitStore(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getGitStoreSnapshot(): GitStoreState {
  return state;
}

function publishGitBadges(workspaceId: string, status: GitStatusDto) {
  const sdk = getAtervesSdk();
  if (!workspaceId || !status.isRepo) {
    sdk.explorer.clear(PLUGIN_ID);
    return;
  }

  const prefix = status.repoRoot ? `${status.repoRoot.replace(/\/+$/, "")}/` : "";
  const badges: Record<string, ExplorerFileBadge> = {};
  for (const f of status.files) {
    const wsRel = prefix ? `${prefix}${f.relPath}` : f.relPath;
    const tone: ExplorerFileBadge["tone"] =
      f.badge === "?"
        ? "muted"
        : f.badge === "D" || f.badge === "U"
          ? "accent"
          : "warning";
    badges[wsRel] = {
      label: f.badge,
      tone,
      title: `Git status: ${f.badge} (${f.relPath})`,
    };
  }
  sdk.explorer.setFileBadges(PLUGIN_ID, workspaceId, badges);
}

export function setGitStatusDirect(status: GitStatusDto) {
  state = { ...state, status, loading: false };
  publishGitBadges(state.workspaceId, status);
  emitChange();
}

export async function refreshGitStatusNow(
  workspaceId = state.workspaceId,
  relDir = state.relDir
): Promise<GitStatusDto> {
  if (!workspaceId) {
    state = {
      workspaceId: "",
      relDir: "",
      status: EMPTY_GIT_STATUS,
      loading: false,
    };
    getAtervesSdk().explorer.clear(PLUGIN_ID);
    emitChange();
    return EMPTY_GIT_STATUS;
  }

  const seq = ++requestSeq;
  state = { ...state, workspaceId, relDir, loading: true };
  emitChange();

  try {
    const next = await getGitStatus(
      workspaceId,
      relDir,
      state.workspaceId === workspaceId && state.relDir === relDir
        ? state.status.lastCheckedUnix
        : null
    );
    if (seq !== requestSeq) return next;
    state = { workspaceId, relDir, status: next, loading: false };
    publishGitBadges(workspaceId, next);
    emitChange();
    return next;
  } catch {
    if (seq !== requestSeq) return state.status;
    state = { workspaceId, relDir, status: EMPTY_GIT_STATUS, loading: false };
    getAtervesSdk().explorer.clear(PLUGIN_ID);
    emitChange();
    return EMPTY_GIT_STATUS;
  }
}

export function scheduleGitRefresh(workspaceId: string, relDir: string) {
  state = { ...state, workspaceId, relDir };
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void refreshGitStatusNow(workspaceId, relDir);
  }, 220);
}

export async function runCheckRemoteAction(
  workspaceId = state.workspaceId,
  relDir = state.relDir
): Promise<GitStatusDto> {
  const sdk = getAtervesSdk();
  const st = await gitCheckRemote(workspaceId, relDir);
  setGitStatusDirect(st);
  const msg =
    st.syncState === "synced"
      ? "Up to date with remote"
      : st.syncState === "ahead"
        ? `Ahead by ${st.ahead} commit${st.ahead === 1 ? "" : "s"}`
        : st.syncState === "behind"
          ? `Behind by ${st.behind} commit${st.behind === 1 ? "" : "s"}`
          : st.syncState === "diverged"
            ? `Diverged (↑${st.ahead} ↓${st.behind})`
            : st.syncState === "no_upstream"
              ? "No upstream branch set"
              : "No remote configured";
  sdk.notifications.info(`Remote checked · ${st.branch || "HEAD"}`, {
    category: "system",
    source: "Git",
    workspaceId,
    message: msg,
  });
  return st;
}

export async function runPushAction(
  setUpstream?: boolean,
  workspaceId = state.workspaceId,
  relDir = state.relDir
): Promise<void> {
  const sdk = getAtervesSdk();
  const needsUpstream =
    setUpstream ?? Boolean(state.status.hasRemote && !state.status.upstream);
  const res = await gitPush(workspaceId, needsUpstream, relDir);
  setGitStatusDirect(res.status);
  sdk.notifications.success("Pushed to remote", {
    category: "system",
    source: "Git",
    workspaceId,
    message: res.output,
  });
}

export function resetGitStore() {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  requestSeq += 1;
  state = {
    workspaceId: "",
    relDir: "",
    status: EMPTY_GIT_STATUS,
    loading: false,
  };
  getAtervesSdk().explorer.clear(PLUGIN_ID);
  emitChange();
}
