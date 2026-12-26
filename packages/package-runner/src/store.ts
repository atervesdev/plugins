import { getAtervesSdk, type ExplorerFileBadge } from "@aterves/plugin-sdk";
import {
  EMPTY_PKG_STATUS,
  PLUGIN_ID,
  getPackageProjectStatus,
  runPackageCommand,
  type PackageManagerId,
  type PackageProjectStatusDto,
} from "./api";

export interface PkgStoreState {
  workspaceId: string;
  relDir: string;
  status: PackageProjectStatusDto;
  loading: boolean;
}

let state: PkgStoreState = {
  workspaceId: "",
  relDir: "",
  status: EMPTY_PKG_STATUS,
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

export function subscribePkgStore(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getPkgStoreSnapshot(): PkgStoreState {
  return state;
}

function publishExplorerDecorations(
  workspaceId: string,
  relDir: string,
  status: PackageProjectStatusDto
) {
  const sdk = getAtervesSdk();
  if (!workspaceId) {
    sdk.explorer.clear(PLUGIN_ID);
    return;
  }

  // Child folders missing node_modules
  const badges: Record<string, ExplorerFileBadge> = {};
  for (const childRel of status.childMissingDeps) {
    badges[childRel] = {
      label: "NO DEPS",
      tone: "warning",
      title: "node_modules missing — open folder to install dependencies",
    };
  }
  sdk.explorer.setFileBadges(PLUGIN_ID, workspaceId, badges);

  // Banner when current JS project is missing node_modules
  if (status.isProject && status.missingNodeModules) {
    const pm = (status.packageManager || "npm") as PackageManagerId;
    sdk.explorer.setBanner(PLUGIN_ID, workspaceId, {
      id: "missing-node-modules",
      title: "Dependencies not installed",
      badge: pm.toUpperCase(),
      subtitle: `${status.projectName || "package.json"} is missing node_modules`,
      tone: "warning",
      actionLabel: `${pm} install`,
      actionTitle: `Open terminal and run: ${pm} install`,
      onAction: () => {
        void triggerInstall(workspaceId, relDir, pm);
      },
    });
  } else {
    sdk.explorer.setBanner(PLUGIN_ID, workspaceId, null);
  }
}

export async function refreshPkgStatusNow(
  workspaceId = state.workspaceId,
  relDir = state.relDir
): Promise<PackageProjectStatusDto> {
  if (!workspaceId) {
    state = {
      workspaceId: "",
      relDir: "",
      status: EMPTY_PKG_STATUS,
      loading: false,
    };
    getAtervesSdk().explorer.clear(PLUGIN_ID);
    emitChange();
    return EMPTY_PKG_STATUS;
  }

  const seq = ++requestSeq;
  state = { ...state, workspaceId, relDir, loading: true };
  emitChange();

  try {
    const next = await getPackageProjectStatus(workspaceId, relDir);
    if (seq !== requestSeq) return next;
    state = { workspaceId, relDir, status: next, loading: false };
    publishExplorerDecorations(workspaceId, relDir, next);
    emitChange();
    return next;
  } catch {
    if (seq !== requestSeq) return state.status;
    state = {
      workspaceId,
      relDir,
      status: EMPTY_PKG_STATUS,
      loading: false,
    };
    getAtervesSdk().explorer.clear(PLUGIN_ID);
    emitChange();
    return EMPTY_PKG_STATUS;
  }
}

export function schedulePkgRefresh(workspaceId: string, relDir: string) {
  state = { ...state, workspaceId, relDir };
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void refreshPkgStatusNow(workspaceId, relDir);
  }, 180);
}

export async function triggerInstall(
  workspaceId = state.workspaceId,
  relDir = state.relDir,
  overridePm?: PackageManagerId
): Promise<void> {
  if (!workspaceId) return;
  const sdk = getAtervesSdk();
  const pm = (overridePm || state.status.packageManager || "npm") as PackageManagerId;
  try {
    const label = await runPackageCommand(
      workspaceId,
      relDir,
      "install",
      undefined,
      overridePm,
      pm
    );
    sdk.notifications.info(`Launched terminal: ${label}`, {
      category: "system",
      source: "Package Runner",
      workspaceId,
    });
  } catch (err) {
    sdk.notifications.error("Failed to launch install command", err, {
      category: "system",
      source: "Package Runner",
      workspaceId,
    });
    throw err;
  }
}

export async function triggerRunScript(
  script: string,
  overridePm?: PackageManagerId,
  workspaceId = state.workspaceId,
  relDir = state.relDir
): Promise<void> {
  if (!workspaceId || !script) return;
  const sdk = getAtervesSdk();
  const pm = (overridePm || state.status.packageManager || "npm") as PackageManagerId;
  try {
    const label = await runPackageCommand(
      workspaceId,
      relDir,
      "run",
      script,
      overridePm,
      pm
    );
    sdk.notifications.info(`Launched terminal: ${label}`, {
      category: "system",
      source: "Package Runner",
      workspaceId,
    });
  } catch (err) {
    sdk.notifications.error(`Failed to run script "${script}"`, err, {
      category: "system",
      source: "Package Runner",
      workspaceId,
    });
    throw err;
  }
}

export function resetPkgStore() {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  requestSeq += 1;
  state = {
    workspaceId: "",
    relDir: "",
    status: EMPTY_PKG_STATUS,
    loading: false,
  };
  getAtervesSdk().explorer.clear(PLUGIN_ID);
  emitChange();
}
