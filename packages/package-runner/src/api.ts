import { getAtervesSdk } from "@aterves/plugin-sdk";

export const PLUGIN_ID = "aterves.package-runner";

export type PackageManagerId = "bun" | "pnpm" | "yarn" | "npm";

export interface PackageScriptDto {
  name: string;
  command: string;
}

export interface PackageProjectStatusDto {
  isProject: boolean;
  projectRoot: string;
  projectName: string;
  packageManager: PackageManagerId | "";
  detectionSource: "packageManager" | "lockfile" | "default" | "";
  lockfile: string | null;
  pmAvailable: boolean;
  hasDependencies: boolean;
  hasNodeModules: boolean;
  missingNodeModules: boolean;
  isWorkspaceRoot: boolean;
  scripts: PackageScriptDto[];
  availableManagers: PackageManagerId[];
  childMissingDeps: string[];
}

export const PACKAGE_MANAGERS: PackageManagerId[] = ["bun", "pnpm", "yarn", "npm"];

export const EMPTY_PKG_STATUS: PackageProjectStatusDto = {
  isProject: false,
  projectRoot: "",
  projectName: "",
  packageManager: "",
  detectionSource: "",
  lockfile: null,
  pmAvailable: false,
  hasDependencies: false,
  hasNodeModules: false,
  missingNodeModules: false,
  isWorkspaceRoot: false,
  scripts: [],
  availableManagers: [],
  childMissingDeps: [],
};

const LOCKFILES: Array<[string, PackageManagerId]> = [
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
];

let cachedManagersPromise: Promise<PackageManagerId[]> | null = null;

export function formatPackageManagerLabel(pm: string): string {
  switch (pm) {
    case "bun":
      return "Bun";
    case "pnpm":
      return "pnpm";
    case "yarn":
      return "Yarn";
    case "npm":
      return "Node / npm";
    default:
      return pm || "JS";
  }
}

function joinRel(base: string, child: string): string {
  const b = base.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const c = child.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!b) return c;
  if (!c) return b;
  return `${b}/${c}`;
}

function hasNonEmptyDeps(pkg: Record<string, unknown>): boolean {
  for (const key of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const val = pkg[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      if (Object.keys(val as Record<string, unknown>).length > 0) return true;
    }
  }
  return false;
}

function parsePackageManagerField(
  pkg: Record<string, unknown>
): PackageManagerId | null {
  const raw = typeof pkg.packageManager === "string" ? pkg.packageManager.trim() : "";
  if (!raw) return null;
  const name = raw.split("@")[0].trim().toLowerCase();
  if (
    name === "bun" ||
    name === "pnpm" ||
    name === "yarn" ||
    name === "npm"
  ) {
    return name;
  }
  return null;
}

function detectAvailableManagers(): Promise<PackageManagerId[]> {
  if (!cachedManagersPromise) {
    cachedManagersPromise = (async () => {
      const sdk = getAtervesSdk();
      if (!sdk.runtime.isTauri()) return [];
      const checks = await Promise.all(
        PACKAGE_MANAGERS.map(async (pm) => {
          try {
            const res = await sdk.process.exec(PLUGIN_ID, pm, ["--version"]);
            return res.success ? pm : null;
          } catch {
            return null;
          }
        })
      );
      return checks.filter((pm): pm is PackageManagerId => pm !== null);
    })();
  }
  return cachedManagersPromise;
}

async function scanChildMissingDeps(
  workspaceId: string,
  relDir: string
): Promise<string[]> {
  const fsApi = getAtervesSdk().createPluginFs(PLUGIN_ID);
  let entries;
  try {
    entries = await fsApi.listDir(workspaceId, relDir);
  } catch {
    return [];
  }

  const dirs = entries.filter(
    (e) => e.isDir && !e.name.startsWith(".") && e.name !== "node_modules"
  );
  if (dirs.length === 0) return [];

  const results = await Promise.all(
    dirs.slice(0, 60).map(async (d) => {
      try {
        const pkgRel = joinRel(d.relPath, "package.json");
        const pkgStat = await fsApi.stat(workspaceId, pkgRel);
        if (!pkgStat.isFile) return null;
        const nmStat = await fsApi.stat(
          workspaceId,
          joinRel(d.relPath, "node_modules")
        );
        if (nmStat.isDir) return null;
        const raw = await fsApi.readText(workspaceId, pkgRel);
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return hasNonEmptyDeps(parsed) ? d.relPath : null;
      } catch {
        return null;
      }
    })
  );

  return results.filter((p): p is string => p !== null);
}

export async function getPackageProjectStatus(
  workspaceId: string,
  relDir = ""
): Promise<PackageProjectStatusDto> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri() || !workspaceId) {
    return EMPTY_PKG_STATUS;
  }

  const fsApi = sdk.createPluginFs(PLUGIN_ID);
  const [enclosingRoot, childMissingDeps, availableManagers] = await Promise.all([
    fsApi.findEnclosing(workspaceId, "package.json", relDir).catch(() => null),
    scanChildMissingDeps(workspaceId, relDir),
    detectAvailableManagers(),
  ]);

  if (enclosingRoot === null) {
    return {
      ...EMPTY_PKG_STATUS,
      availableManagers,
      childMissingDeps,
    };
  }

  const pkgRelPath = joinRel(enclosingRoot, "package.json");
  let pkg: Record<string, unknown>;
  try {
    const raw = await fsApi.readText(workspaceId, pkgRelPath);
    pkg = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {
      ...EMPTY_PKG_STATUS,
      availableManagers,
      childMissingDeps,
    };
  }

  // Check lockfiles, node_modules, and pnpm-workspace.yaml in parallel
  const [lockStats, nmStat, rootNmStat, pnpmWsStat] = await Promise.all([
    Promise.all(
      LOCKFILES.map(async ([file, pm]) => {
        const st = await fsApi
          .stat(workspaceId, joinRel(enclosingRoot, file))
          .catch(() => null);
        return st?.isFile ? ([file, pm] as const) : null;
      })
    ),
    fsApi
      .stat(workspaceId, joinRel(enclosingRoot, "node_modules"))
      .catch(() => null),
    enclosingRoot
      ? fsApi.stat(workspaceId, "node_modules").catch(() => null)
      : Promise.resolve(null),
    fsApi
      .stat(workspaceId, joinRel(enclosingRoot, "pnpm-workspace.yaml"))
      .catch(() => null),
  ]);

  const foundLock = lockStats.find((entry) => entry !== null) ?? null;
  const fieldPm = parsePackageManagerField(pkg);

  let packageManager: PackageManagerId;
  let detectionSource: "packageManager" | "lockfile" | "default";
  if (fieldPm) {
    packageManager = fieldPm;
    detectionSource = "packageManager";
  } else if (foundLock) {
    packageManager = foundLock[1];
    detectionSource = "lockfile";
  } else {
    packageManager = "npm";
    detectionSource = "default";
  }

  const hasDependencies = hasNonEmptyDeps(pkg);
  const hasNodeModules = Boolean(nmStat?.isDir || rootNmStat?.isDir);
  const missingNodeModules = hasDependencies && !hasNodeModules;
  const isWorkspaceRoot = Boolean(pkg.workspaces || pnpmWsStat?.isFile);

  const scriptsObj =
    pkg.scripts && typeof pkg.scripts === "object" && !Array.isArray(pkg.scripts)
      ? (pkg.scripts as Record<string, unknown>)
      : {};
  const scripts: PackageScriptDto[] = Object.entries(scriptsObj)
    .filter(([, v]) => typeof v === "string")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, command]) => ({ name, command: String(command) }));

  const fallbackName = enclosingRoot
    ? enclosingRoot.split("/").pop() || "project"
    : "project";
  const projectName =
    typeof pkg.name === "string" && pkg.name.trim()
      ? pkg.name.trim()
      : fallbackName;

  return {
    isProject: true,
    projectRoot: enclosingRoot,
    projectName,
    packageManager,
    detectionSource,
    lockfile: foundLock ? foundLock[0] : null,
    pmAvailable: availableManagers.includes(packageManager),
    hasDependencies,
    hasNodeModules,
    missingNodeModules,
    isWorkspaceRoot,
    scripts,
    availableManagers,
    childMissingDeps,
  };
}

export async function runPackageCommand(
  workspaceId: string,
  relDir: string | undefined,
  action: "install" | "run",
  script?: string,
  overridePm?: PackageManagerId,
  fallbackPm: PackageManagerId = "npm"
): Promise<string> {
  const sdk = getAtervesSdk();
  if (!sdk.runtime.isTauri()) {
    throw new Error("Terminal launch requires the desktop app.");
  }
  const pm = overridePm || fallbackPm || "npm";
  const args =
    action === "install"
      ? ["install"]
      : script
        ? ["run", script]
        : ["install"];
  return sdk.shell.openTerminal(PLUGIN_ID, workspaceId, pm, args, {
    relDir: relDir || "",
    enclosingMarker: "package.json",
  });
}
