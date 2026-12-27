import { useSyncExternalStore } from "react";
import { GitBranch } from "lucide-react";
import {
  getAtervesSdk,
  type ModuleRuntimeContext,
  type WorkspaceEntry,
  type WorkspaceItem,
} from "@aterves/plugin-sdk";
import { PLUGIN_ID, addToGitignore, type GitStatusDto } from "./api";
import { GitCloneModal } from "./GitCloneModal";
import { GitCommitModal } from "./GitCommitModal";
import { GitConfigCard } from "./GitConfigCard";
import { GitIgnoreModal } from "./GitIgnoreModal";
import { GitInitModal } from "./GitInitModal";
import { GitPane } from "./GitPane";
import { GitRemoteModal } from "./GitRemoteModal";
import { GitStatusPopover } from "./GitStatusPopover";
import {
  getGitStoreSnapshot,
  refreshGitStatusNow,
  resetGitStore,
  runCheckRemoteAction,
  runPushAction,
  scheduleGitRefresh,
  setGitStatusDirect,
  subscribeGitStore,
} from "./store";

const sdk = getAtervesSdk();

const DRAWER_ID = "aterves.git:source-control";
const GIT_IGNORE_MODAL_ID = "aterves.git:gitignore";
const GIT_CLONE_MODAL_ID = "aterves.git:clone";
const GIT_INIT_MODAL_ID = "aterves.git:init";
const GIT_COMMIT_MODAL_ID = "aterves.git:commit";
const GIT_REMOTE_MODAL_ID = "aterves.git:remote";

let latestCtx: ModuleRuntimeContext | null = null;
let unsubs: Array<() => void> = [];

function bindEvents() {
  if (unsubs.length > 0) return;
  unsubs = [
    sdk.events.on("workspace:dir-changed", (payload) => {
      const p = payload as
        | { workspaceId?: string; relDir?: string; screen?: string }
        | undefined;
      if (!p?.workspaceId) {
        resetGitStore();
        return;
      }
      scheduleGitRefresh(p.workspaceId, p.relDir ?? "");
    }),
    sdk.events.on("git:open-clone", (payload) => {
      const opts = payload as { destination?: "workspace" | "folder" } | undefined;
      latestCtx?.openModal(GIT_CLONE_MODAL_ID, {
        destination: opts?.destination ?? "workspace",
      });
    }),
    sdk.events.on("git:refresh-status", () => {
      void refreshGitStatusNow();
    }),
    sdk.events.on("git:check-remote", () => {
      void runCheckRemoteAction().catch((err) => {
        sdk.notifications.error("Remote check failed", err, {
          category: "system",
          source: "Git",
        });
      });
    }),
    sdk.events.on("git:push", () => {
      void runPushAction().catch((err) => {
        sdk.notifications.error("Git push failed", err, {
          category: "system",
          source: "Git",
        });
      });
    }),
  ];
}

bindEvents();

function getSelectedTargets(
  item: WorkspaceItem | null,
  ctx: ModuleRuntimeContext
): WorkspaceItem[] {
  if (item && ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1) {
    const set = new Set(ctx.selectedIds);
    return ctx.items.filter((i) => set.has(i.id));
  }
  if (item) return [item];
  if (ctx.selectedIds.length > 0) {
    const set = new Set(ctx.selectedIds);
    return ctx.items.filter((i) => set.has(i.id));
  }
  return [];
}

function GitStatusPill({
  ctx,
  open,
  toggle,
}: {
  ctx: ModuleRuntimeContext;
  open: boolean;
  toggle: () => void;
}) {
  const { status } = useSyncExternalStore(
    subscribeGitStore,
    getGitStoreSnapshot
  );
  const supported = Boolean(
    ctx.activeWorkspace && ctx.screen === "workspace" && status.isRepo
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
        title="Git · No Git repository here"
      >
        <GitBranch className="w-3 h-3 stroke-[1.5] shrink-0 opacity-60" />
        <span>Git</span>
      </button>
    );
  }

  const dirty =
    status.stagedCount + status.modifiedCount + status.untrackedCount;

  return (
    <button
      type="button"
      onClick={toggle}
      className="h-full px-2 flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
      style={{
        backgroundColor: open ? "var(--bg-active)" : "transparent",
        color: dirty > 0 ? "var(--ink-primary)" : "var(--ink-secondary)",
      }}
      title={`Git Â· ${status.branch || "HEAD"}${
        dirty > 0 ? ` (${dirty} uncommitted)` : " (clean)"
      }`}
    >
      <GitBranch
        className="w-3 h-3 stroke-[1.5] shrink-0"
        style={{ color: dirty > 0 ? "var(--accent)" : "var(--ink-muted)" }}
      />
      <span className="max-w-[140px] truncate">{status.branch || "HEAD"}</span>
      {dirty > 0 && <span style={{ color: "var(--accent)" }}>*{dirty}</span>}
      {status.ahead > 0 && (
        <span style={{ color: "var(--accent)" }}>â†‘{status.ahead}</span>
      )}
      {status.behind > 0 && (
        <span style={{ color: "#d97706" }}>â†“{status.behind}</span>
      )}
    </button>
  );
}

function GitDrawerBody({
  ctx,
  onClose,
}: {
  ctx: ModuleRuntimeContext;
  onClose: () => void;
}) {
  latestCtx = ctx;
  const { status } = useSyncExternalStore(
    subscribeGitStore,
    getGitStoreSnapshot
  );
  if (!ctx.activeWorkspace || ctx.screen !== "workspace" || !status.isRepo) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center px-6 py-8 text-center gap-2.5 select-none">
        <GitBranch
          className="w-5 h-5 stroke-[1.35]"
          style={{ color: "var(--ink-faint)" }}
        />
        <div
          className="text-[12px] font-normal"
          style={{ color: "var(--ink-primary)" }}
        >
          Not a Git repository
        </div>
        <p
          className="text-[11px] font-light max-w-[380px] leading-relaxed"
          style={{ color: "var(--ink-muted)" }}
        >
          No Git repository here — open a folder with a .git directory or
          initialize one from the context menu.
        </p>
        {ctx.activeWorkspace && ctx.screen === "workspace" && (
          <button
            type="button"
            onClick={() => ctx.openModal(GIT_INIT_MODAL_ID)}
            className="mt-1 h-7 px-3 border rounded-[2px] text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            Initialize Repository
          </button>
        )}
      </div>
    );
  }
  return (
    <GitStatusPopover
      status={status}
      workspaceName={ctx.activeWorkspace?.name ?? ""}
      onClose={onClose}
      onCheckRemote={async () => {
        await runCheckRemoteAction(ctx.activeWorkspaceId, ctx.activeRelDir);
      }}
      onPush={async (setUpstream) => {
        await runPushAction(setUpstream, ctx.activeWorkspaceId, ctx.activeRelDir);
      }}
      onOpenCommit={() => ctx.openModal(GIT_COMMIT_MODAL_ID)}
      onOpenRemote={() => ctx.openModal(GIT_REMOTE_MODAL_ID)}
      onOpenHistory={() => ctx.openPluginTab(PLUGIN_ID)}
      onOpenGitIgnore={() => ctx.openModal(GIT_IGNORE_MODAL_ID)}
      onOpenGitConfig={() => ctx.openSettings?.("tools", "git")}
    />
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.GIT",
  apiVersion: 1,
  name: "Git Integration",
  jpName: "ç‰ˆç®¡ç†",
  version: "1.0.1",
  author: "Aterves",
  category: "workspace",
  order: 9,
  enabled: true,

  tab: {
    title: "Git History",
    jpTitle: "ç‰ˆç®¡ç†",
    titleKey: "gitTitle",
    icon: "git-branch",
    singleton: true,
  },

  onActivate: (ctx) => {
    if (ctx) {
      latestCtx = ctx;
      if (ctx.activeWorkspaceId) {
        scheduleGitRefresh(ctx.activeWorkspaceId, ctx.activeRelDir);
      }
    }
    bindEvents();
  },

  onDeactivate: () => {
    for (const u of unsubs) u();
    unsubs = [];
    latestCtx = null;
    resetGitStore();
  },

  statusBarDrawers: [
    {
      id: DRAWER_ID,
      title: "Source Control",
      order: 10,
      isVisible: (ctx) => {
        latestCtx = ctx;
        return true;
      },
      badge: () => {
        const s = getGitStoreSnapshot().status;
        if (!s.isRepo) return null;
        const dirty = s.stagedCount + s.modifiedCount + s.untrackedCount;
        return dirty > 0 ? dirty : null;
      },
      renderPill: (ctx, { open, toggle }) => {
        latestCtx = ctx;
        return <GitStatusPill ctx={ctx} open={open} toggle={toggle} />;
      },
      render: (ctx, close) => <GitDrawerBody ctx={ctx} onClose={close} />,
    },
  ],

  settingsSections: [
    {
      id: "git",
      page: "tools",
      tabLabel: "Git",
      tabJpLabel: "Git",
      keywords: ["git", "user", "name", "email", "branch", "credential", "config"],
      order: 20,
      render: () => <GitConfigCard />,
    },
  ],

  contextActions: [
    {
      id: "git-init",
      moduleId: PLUGIN_ID,
      label: "Git Initâ€¦",
      target: "background",
      secondary: true,
      group: "metadata",
      when: (ctx) =>
        Boolean(ctx.activeWorkspace && !getGitStoreSnapshot().status.isRepo),
    },
    {
      id: "git-add-gitignore",
      moduleId: PLUGIN_ID,
      label: "Add to .gitignore",
      target: "item",
      secondary: true,
      group: "metadata",
      when: (ctx) =>
        Boolean(ctx.activeWorkspace && getGitStoreSnapshot().status.isRepo),
    },
    {
      id: "git-menu",
      moduleId: PLUGIN_ID,
      label: "Git",
      target: "background",
      secondary: true,
      group: "metadata",
      when: (ctx) =>
        Boolean(ctx.activeWorkspace && getGitStoreSnapshot().status.isRepo),
      children: [
        {
          id: "git-commit",
          moduleId: PLUGIN_ID,
          label: "Commit Changesâ€¦",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-check-remote",
          moduleId: PLUGIN_ID,
          label: "Check Remote",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-push",
          moduleId: PLUGIN_ID,
          label: "Push",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-set-remote",
          moduleId: PLUGIN_ID,
          label: "Configure Remoteâ€¦",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-history",
          moduleId: PLUGIN_ID,
          label: "Commit Historyâ€¦",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-gitignore-templates",
          moduleId: PLUGIN_ID,
          label: ".gitignore Templatesâ€¦",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-global-config",
          moduleId: PLUGIN_ID,
          label: "Global Git Configâ€¦",
          target: "background",
          group: "metadata",
        },
      ],
    },
  ],

  onAction: async (action, item, ctx) => {
    latestCtx = ctx;
    if (action.id === "git-add-gitignore") {
      if (!ctx.activeWorkspace) return;
      const targets = getSelectedTargets(item, ctx);
      const relPaths = targets.map((t) => t.relPath).filter(Boolean);
      if (relPaths.length === 0) return;
      try {
        const res = await addToGitignore(
          ctx.activeWorkspace.id,
          relPaths,
          ctx.activeRelDir
        );
        void refreshGitStatusNow(ctx.activeWorkspace.id, ctx.activeRelDir);
        if (res.addedCount === 0) {
          sdk.notifications.info("Already ignored", {
            category: "system",
            source: "Git",
            workspaceId: ctx.activeWorkspace.id,
            message: "Selected path(s) are already in .gitignore.",
          });
        } else {
          sdk.notifications.success(
            `Added ${res.addedCount} ${
              res.addedCount === 1 ? "entry" : "entries"
            } to .gitignore`,
            {
              category: "system",
              source: "Git",
              workspaceId: ctx.activeWorkspace.id,
            }
          );
        }
      } catch (err) {
        sdk.notifications.error("Failed to update .gitignore", err, {
          category: "system",
          source: "Git",
          workspaceId: ctx.activeWorkspace.id,
        });
      }
    } else if (action.id === "git-init") {
      ctx.openModal(GIT_INIT_MODAL_ID);
    } else if (action.id === "git-commit") {
      ctx.openModal(GIT_COMMIT_MODAL_ID);
    } else if (action.id === "git-set-remote") {
      ctx.openModal(GIT_REMOTE_MODAL_ID);
    } else if (action.id === "git-check-remote") {
      void runCheckRemoteAction(ctx.activeWorkspaceId, ctx.activeRelDir).catch(
        (err) => {
          sdk.notifications.error("Remote check failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ctx.activeWorkspaceId,
          });
        }
      );
    } else if (action.id === "git-push") {
      void runPushAction(undefined, ctx.activeWorkspaceId, ctx.activeRelDir).catch(
        (err) => {
          sdk.notifications.error("Git push failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ctx.activeWorkspaceId,
          });
        }
      );
    } else if (action.id === "git-history") {
      ctx.openPluginTab(PLUGIN_ID);
    } else if (action.id === "git-gitignore-templates") {
      ctx.openModal(GIT_IGNORE_MODAL_ID);
    } else if (action.id === "git-global-config") {
      ctx.openSettings?.("tools", "git");
    }
  },

  paletteCommands: (ctx) => {
    latestCtx = ctx;
    const { status } = getGitStoreSnapshot();
    const cmds = [
      {
        id: "clone",
        label: "Git: Clone Repository from URLâ€¦",
        keywords: ["git", "clone", "repo", "github", "url"],
        badge: "GIT",
        run: () =>
          ctx.openModal(GIT_CLONE_MODAL_ID, {
            destination: ctx.activeWorkspace ? "folder" : "workspace",
          }),
      },
      {
        id: "global-config",
        label: "Git: Global Config (user.name, user.email)â€¦",
        keywords: ["git", "config", "email", "name", "branch"],
        badge: "GIT",
        run: () => ctx.openSettings?.("tools", "git"),
      },
    ];

    if (ctx.activeWorkspace && status.isRepo) {
      cmds.push(
        {
          id: "history",
          label: "Git: Open Commit History & Diffs",
          keywords: ["git", "history", "log", "commits", "diff", "stash"],
          badge: "GIT",
          run: () => ctx.openPluginTab(PLUGIN_ID),
        },
        {
          id: "commit",
          label: "Git: Commit Changesâ€¦",
          keywords: ["git", "commit", "stage", "save"],
          badge: "GIT",
          run: () => ctx.openModal(GIT_COMMIT_MODAL_ID),
        },
        {
          id: "check-remote",
          label: "Git: Check Remote (fetch --prune)",
          keywords: ["git", "fetch", "remote", "sync", "check"],
          badge: "GIT",
          run: () => {
            void runCheckRemoteAction(ctx.activeWorkspaceId, ctx.activeRelDir).catch(
              (err) => {
                sdk.notifications.error("Remote check failed", err, {
                  category: "system",
                  source: "Git",
                  workspaceId: ctx.activeWorkspaceId,
                });
              }
            );
          },
        },
        {
          id: "push",
          label: "Git: Push to Remote",
          keywords: ["git", "push", "remote", "upload"],
          badge: "GIT",
          run: () => {
            void runPushAction(
              undefined,
              ctx.activeWorkspaceId,
              ctx.activeRelDir
            ).catch((err) => {
              sdk.notifications.error("Git push failed", err, {
                category: "system",
                source: "Git",
                workspaceId: ctx.activeWorkspaceId,
              });
            });
          },
        },
        {
          id: "gitignore",
          label: "Git: .gitignore Templatesâ€¦",
          keywords: ["git", "gitignore", "ignore", "templates"],
          badge: "GIT",
          run: () => ctx.openModal(GIT_IGNORE_MODAL_ID),
        }
      );
    } else if (ctx.activeWorkspace) {
      cmds.push({
        id: "init",
        label: "Git: Initialize Repository Hereâ€¦",
        keywords: ["git", "init", "repository", "new"],
        badge: "GIT",
        run: () => ctx.openModal(GIT_INIT_MODAL_ID),
      });
    }

    return cmds;
  },

  renderPane: ({ ctx }) => {
    latestCtx = ctx;
    return ctx.activeWorkspace ? (
      <GitPane
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        relDir={ctx.activeRelDir}
        onOpenRelPath={ctx.openWorkspaceRelPath}
        onStatusChange={(st: GitStatusDto) => setGitStatusDirect(st)}
      />
    ) : null;
  },

  renderModal: (ctx) => {
    latestCtx = ctx;
    const { status } = getGitStoreSnapshot();

    if (ctx.activeModal?.id === GIT_IGNORE_MODAL_ID && ctx.activeWorkspace) {
      return (
        <GitIgnoreModal
          workspaceId={ctx.activeWorkspace.id}
          workspaceName={ctx.activeWorkspace.name}
          relDir={ctx.activeRelDir}
          onClose={ctx.closeModal}
          onChanged={() =>
            void refreshGitStatusNow(ctx.activeWorkspaceId, ctx.activeRelDir)
          }
        />
      );
    }
    if (ctx.activeModal?.id === GIT_INIT_MODAL_ID && ctx.activeWorkspace) {
      return (
        <GitInitModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          targetPath={ctx.currentFullPath || ctx.activeWorkspace.path}
          onClose={ctx.closeModal}
          onInitialized={(st: GitStatusDto) => {
            setGitStatusDirect(st);
            void ctx.refreshWorkspace();
          }}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_COMMIT_MODAL_ID && ctx.activeWorkspace) {
      if (!status.isRepo) return null;
      return (
        <GitCommitModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          status={status}
          onClose={ctx.closeModal}
          onCommitted={(st: GitStatusDto) => setGitStatusDirect(st)}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_REMOTE_MODAL_ID && ctx.activeWorkspace) {
      return (
        <GitRemoteModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          hasRemote={status.hasRemote}
          currentUrl={status.remoteUrl}
          onClose={ctx.closeModal}
          onUpdated={(st: GitStatusDto) => setGitStatusDirect(st)}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_CLONE_MODAL_ID) {
      const payload = ctx.activeModal.payload as
        | { destination?: "workspace" | "folder" }
        | undefined;
      return (
        <GitCloneModal
          rootDir={ctx.rootDir ?? null}
          targetWorkspaceId={ctx.activeWorkspace?.id}
          targetRelDir={ctx.activeRelDir}
          targetBasePath={ctx.currentFullPath || ctx.activeWorkspace?.path}
          defaultDestination={payload?.destination ?? "workspace"}
          onClose={ctx.closeModal}
          onCloned={(workspace: WorkspaceEntry) => {
            sdk.events.emit("workspace:registered", workspace);
          }}
          onClonedIntoFolder={() => {
            void ctx.refreshWorkspace();
            void refreshGitStatusNow(ctx.activeWorkspaceId, ctx.activeRelDir);
          }}
        />
      );
    }
    return null;
  },

  docs: {
    summary:
      "Menu-first Git integration with workspace detection, Explorer file badges, bottom Source Control drawer, global config, .gitignore templates, clone from URL, manual remote check, commit history, and push.",
    capabilities: [
      "Automatic local .git workspace detection with Explorer modified/staged/untracked badges",
      "Bottom Source Control drawer with click-to-check remote sync status & push",
      "Clone repositories directly into Aterves Workspaces or the active folder from a URL",
      "Global Git config editor registered in Settings -> Tools & Binaries -> Git",
      ".gitignore template picker and right-click Add to .gitignore",
      "On-demand Commit History, Working Tree / Staged Diffs, and Stash viewer",
    ],
    aiContext:
      "Git Integration (aterves.git): menu-first Git tools including global config, .gitignore templates, clone URL, commit, remote check, history viewer, and push.",
  },
});
