import { useSyncExternalStore } from "react";
import { AlertTriangle, Package } from "lucide-react";
import { getAtervesSdk, type ModuleRuntimeContext } from "@aterves/plugin-sdk";
import { PLUGIN_ID, type PackageManagerId } from "./api";
import { PackageRunnerPopover } from "./PackageRunnerPopover";
import {
  getPkgStoreSnapshot,
  refreshPkgStatusNow,
  resetPkgStore,
  schedulePkgRefresh,
  subscribePkgStore,
  triggerInstall,
  triggerRunScript,
} from "./store";

const sdk = getAtervesSdk();
const DRAWER_ID = "aterves.package-runner:scripts";

const PM_COLORS: Record<string, string> = {
  bun: "#f472b6",
  pnpm: "#f59e0b",
  yarn: "#38bdf8",
  npm: "#22a06b",
};

let unsubs: Array<() => void> = [];

function bindEvents() {
  if (unsubs.length > 0) return;
  unsubs = [
    sdk.events.on("workspace:dir-changed", (payload) => {
      const p = payload as
        | { workspaceId?: string; relDir?: string; screen?: string }
        | undefined;
      if (!p?.workspaceId) {
        resetPkgStore();
        return;
      }
      schedulePkgRefresh(p.workspaceId, p.relDir ?? "");
    }),
    sdk.events.on("package-runner:install", () => {
      void triggerInstall();
    }),
  ];
}

bindEvents();

function PkgStatusPill({
  ctx,
  open,
  toggle,
}: {
  ctx: ModuleRuntimeContext;
  open: boolean;
  toggle: () => void;
}) {
  const { status } = useSyncExternalStore(
    subscribePkgStore,
    getPkgStoreSnapshot
  );
  const supported = Boolean(
    ctx.activeWorkspace && ctx.screen === "workspace" && status.isProject
  );
  if (!supported) {
    return (
      <button
        type="button"
        onClick={toggle}
        className="h-full px-2 flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        style={{
          backgroundColor: open ? "var(--bg-active)" : "transparent",
          color: "var(--ink-faint)",
        }}
        title="Scripts · No package.json found here"
      >
        <Package className="w-3 h-3 stroke-[1.5] shrink-0 opacity-60" />
        <span>Scripts</span>
      </button>
    );
  }

  const pm = status.packageManager || "npm";
  return (
    <button
      type="button"
      onClick={toggle}
      className="h-full px-2 flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
      style={{
        backgroundColor: open ? "var(--bg-active)" : "transparent",
        color: status.missingNodeModules ? "#d97706" : "var(--ink-secondary)",
      }}
      title={`${status.projectName || "package.json"} (${pm}) Â· ${status.scripts.length} script(s)`}
    >
      <Package
        className="w-3 h-3 stroke-[1.5] shrink-0"
        style={{
          color: status.missingNodeModules
            ? "#d97706"
            : PM_COLORS[pm] ?? "var(--accent)",
        }}
      />
      <span className="uppercase">{pm}</span>
      {status.scripts.length > 0 && (
        <span style={{ color: "var(--ink-faint)" }}>
          Â· {status.scripts.length}
        </span>
      )}
      {status.missingNodeModules && (
        <AlertTriangle className="w-3 h-3 shrink-0" style={{ color: "#d97706" }} />
      )}
    </button>
  );
}

function PkgDrawerBody({
  ctx,
  onClose,
}: {
  ctx: ModuleRuntimeContext;
  onClose: () => void;
}) {
  const { status } = useSyncExternalStore(
    subscribePkgStore,
    getPkgStoreSnapshot
  );
  if (!ctx.activeWorkspace || ctx.screen !== "workspace" || !status.isProject) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center px-6 py-8 text-center gap-2.5 select-none">
        <Package
          className="w-5 h-5 stroke-[1.35]"
          style={{ color: "var(--ink-faint)" }}
        />
        <div
          className="text-[12px] font-normal"
          style={{ color: "var(--ink-primary)" }}
        >
          No supported project detected
        </div>
        <p
          className="text-[11px] font-light max-w-[380px] leading-relaxed"
          style={{ color: "var(--ink-muted)" }}
        >
          No package.json found here — open a JavaScript/TypeScript project
          folder to view and run scripts.
        </p>
      </div>
    );
  }
  return (
    <PackageRunnerPopover
      status={status}
      onClose={onClose}
      onRunScript={async (script: string, overridePm?: PackageManagerId) => {
        await triggerRunScript(
          script,
          overridePm,
          ctx.activeWorkspaceId,
          ctx.activeRelDir
        );
      }}
      onInstall={async (overridePm?: PackageManagerId) => {
        await triggerInstall(
          ctx.activeWorkspaceId,
          ctx.activeRelDir,
          overridePm
        );
      }}
      onRefresh={async () => {
        await refreshPkgStatusNow(ctx.activeWorkspaceId, ctx.activeRelDir);
      }}
    />
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.PKGRUN",
  apiVersion: 1,
  name: "Package Runner",
  jpName: "å®Ÿè¡Œãƒ»ãƒ‘ãƒƒã‚±ãƒ¼ã‚¸",
  version: "1.0.0",
  author: "Aterves",
  category: "workspace",
  order: 10,
  enabled: true,

  onActivate: (ctx) => {
    bindEvents();
    if (ctx?.activeWorkspaceId) {
      schedulePkgRefresh(ctx.activeWorkspaceId, ctx.activeRelDir);
    }
  },

  onDeactivate: () => {
    for (const u of unsubs) u();
    unsubs = [];
    resetPkgStore();
  },

  statusBarDrawers: [
    {
      id: DRAWER_ID,
      title: "Scripts",
      order: 20,
      isVisible: () => true,
      badge: () => {
        const st = getPkgStoreSnapshot().status;
        return st.isProject && st.scripts.length > 0 ? st.scripts.length : null;
      },
      renderPill: (ctx, { open, toggle }) => (
        <PkgStatusPill ctx={ctx} open={open} toggle={toggle} />
      ),
      render: (ctx, close) => <PkgDrawerBody ctx={ctx} onClose={close} />,
    },
  ],

  contextActions: [
    {
      id: "pkg-install",
      moduleId: PLUGIN_ID,
      label: "Install Dependencies",
      target: "background",
      secondary: true,
      group: "metadata",
      when: (ctx) =>
        Boolean(ctx.activeWorkspace && getPkgStoreSnapshot().status.isProject),
    },
  ],

  onAction: async (action, _item, ctx) => {
    if (action.id === "pkg-install") {
      await triggerInstall(ctx.activeWorkspaceId, ctx.activeRelDir);
    }
  },

  paletteCommands: (ctx) => {
    const { status } = getPkgStoreSnapshot();
    if (!ctx.activeWorkspace || !status.isProject) return [];
    const pm = (status.packageManager || "npm") as PackageManagerId;
    return [
      {
        id: "install",
        label: `Install Dependencies (${pm} install)`,
        subLabel: status.projectName || "package.json",
        keywords: ["npm", "bun", "pnpm", "yarn", "install", "dependencies", "node_modules"],
        badge: pm.toUpperCase(),
        run: () => triggerInstall(ctx.activeWorkspaceId, ctx.activeRelDir, pm),
      },
      ...status.scripts.slice(0, 12).map((s) => ({
        id: `script:${s.name}`,
        label: `Run Script: ${s.name}`,
        subLabel: `${pm} run ${s.name} Â· ${s.command}`,
        keywords: ["script", "run", pm, s.name, s.command],
        badge: "RUN",
        run: () =>
          triggerRunScript(
            s.name,
            pm,
            ctx.activeWorkspaceId,
            ctx.activeRelDir
          ),
      })),
    ];
  },

  docs: {
    summary:
      "Auto-detects Node.js (npm), Bun, pnpm, and Yarn repositories, lists package.json scripts to run in the OS terminal, and warns when node_modules is missing.",
    capabilities: [
      "Detects Bun, pnpm, Yarn, and npm via packageManager field and lockfiles",
      "Bottom status bar drawer listing all package.json scripts with inline PM switcher and one-click terminal Run",
      "Explorer warning banner, subfolder missing-deps badges, and Install button when node_modules is missing",
    ],
    aiContext:
      "Package Runner (aterves.package-runner): detects JS/TS projects, displays runnable package.json scripts in the bottom drawer, and installs missing dependencies in the OS terminal.",
  },
});
