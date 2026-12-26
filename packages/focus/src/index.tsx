import { useSyncExternalStore } from "react";
import { ArrowUpRight, Timer } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { FloatingFocusTimer, FocusStatusPill } from "./FloatingFocusTimer";
import { FocusPane } from "./FocusPane";
import {
  closeFloatingFocus,
  formatTimerClock,
  getDisplaySeconds,
  getFocusState,
  hydrateFocus,
  openFloatingFocus,
  pauseFocusTimer,
  setFocusWorkspaceContext,
  subscribeFocus,
  toggleFloatingFocus,
} from "./store";

const PLUGIN_ID = "aterves.focus";
const sdk = getAtervesSdk();

let unsubWorkspace: (() => void) | null = null;

function bindEvents() {
  if (!unsubWorkspace) {
    unsubWorkspace = sdk.events.on("workspace:active-changed", (payload) => {
      const p = payload as { workspaceId?: string } | undefined;
      if (typeof p?.workspaceId === "string") {
        setFocusWorkspaceContext(p.workspaceId);
      }
    });
  }
}

bindEvents();
void hydrateFocus();

function FocusTitleBarButton({ title }: { title: string }) {
  const open = useSyncExternalStore(subscribeFocus, getFocusState).floatingOpen;
  return (
    <button
      onClick={toggleFloatingFocus}
      className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
      style={{ color: open ? "var(--accent)" : "var(--ink-muted)" }}
      title={`${title} (Alt+P)`}
      aria-label={title}
    >
      <Timer className="w-3.5 h-3.5 stroke-[1.3]" />
    </button>
  );
}

function HomeFocusWidget({
  openPluginTab,
}: {
  openPluginTab: (pluginId: string, state?: unknown) => void;
}) {
  const s = useSyncExternalStore(subscribeFocus, getFocusState);
  const displaySec = getDisplaySeconds(s);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => openFloatingFocus()}
        className="w-full pl-5 pr-11 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Timer
            className={`w-3.5 h-3.5 stroke-[1.35] shrink-0 ${s.running ? "animate-pulse" : ""}`}
            style={{ color: "var(--accent)" }}
          />
          <div className="min-w-0">
            <div className="aterves-title text-[12px] truncate" style={{ color: "var(--ink-primary)" }}>
              Focus Timer
            </div>
            <div className="font-mono-tech text-[9.5px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
              {s.running
                ? `RUNNING Â· ${formatTimerClock(displaySec)}`
                : "POMODORO Â· STOPWATCH"}
            </div>
          </div>
        </div>
        <kbd
          className="font-mono-tech text-[9.5px] px-1.5 py-0.5 border"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
        >
          Alt+P
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => openPluginTab(PLUGIN_ID)}
        title="Open Focus Studio tab (Alt+Shift+P)"
        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] cursor-pointer"
        style={{ color: "var(--ink-muted)" }}
      >
        <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
      </button>
    </div>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.19",
  apiVersion: 1,
  order: 19,
  category: "studio",
  name: "Focus Timer",
  jpName: "é›†ä¸­",
  enabled: true,
  tab: {
    title: "Focus Timer",
    jpTitle: "é›†ä¸­",
    titleKey: "focusTitle",
    icon: "timer",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Focus Timer",
    jpLabel: "é›†ä¸­",
    labelKey: "focusTitle",
    icon: "timer",
    order: 20,
  },
  titleBarActions: [
    {
      id: "focus:toggle-floating",
      order: 10,
      render: (ctx) => <FocusTitleBarButton title={ctx.t.focusQuickTitle || "Focus Timer"} />,
    },
  ],
  statusBarItems: [
    {
      id: "focus:status-pill",
      align: "right",
      order: 30,
      render: (ctx) => (
        <div className="flex items-center h-full scale-[0.9] origin-right">
          <FocusStatusPill
            hideWhenActive={Boolean(ctx.isPluginOpen?.(PLUGIN_ID))}
            onOpenFocus={() => ctx.openPluginTab(PLUGIN_ID)}
          />
        </div>
      ),
    },
  ],
  renderPane: ({ ctx }) => (
    <FocusPane
      t={ctx.t}
      bilingual={ctx.bilingual}
      workspaces={ctx.workspaces}
      activeWorkspaceId={ctx.activeWorkspaceId}
    />
  ),
  renderOverlay: (ctx) => (
    <FloatingFocusTimer
      t={ctx.t}
      bilingual={ctx.bilingual}
      onOpenFullPage={() => ctx.openPluginTab(PLUGIN_ID)}
    />
  ),
  paletteCommands: (ctx) => [
    {
      id: "quick-focus",
      section: "commands",
      label: ctx.t.focusQuickTitle || "Quick Focus Timer",
      subLabel: ctx.t.focusQuickDesc || "Toggle floating Pomodoro & stopwatch timer",
      keywords: ["focus", "pomodoro", "timer", "stopwatch", "concentration", "é›†ä¸­"],
      shortcut: "alt+p",
      icon: "timer",
      run: () => openFloatingFocus(),
    },
    {
      id: "open-focus",
      section: "navigation",
      label: ctx.t.focusTitle || "Focus Studio",
      subLabel: ctx.bilingual ? "é›†ä¸­" : undefined,
      keywords: ["focus", "pomodoro", "timer", "sessions", "goal", "é›†ä¸­"],
      shortcut: "Alt+Shift+P",
      icon: "timer",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  shortcutDocs: [
    { keys: "Alt + P", action: "Floating Focus Timer", category: "studio" },
    { keys: "Alt + Shift + P", action: "Focus Studio", category: "studio" },
  ],
  homeWidgets: [
    {
      id: "quick-focus",
      title: "Focus Timer",
      order: 20,
      render: ({ openPluginTab }) => <HomeFocusWidget openPluginTab={openPluginTab} />,
    },
  ],
  docs: {
    summary:
      "Dual-mode Pomodoro & stopwatch focus timer with floating Alt+P mini-timer, StatusBar live pill, zen chime, and SQLite session log.",
    capabilities: [
      "Floating Alt+P Pomodoro & stopwatch timer that stays running across tabs",
      "Full Focus Studio tab with geometric dial, daily goal tracker, and 14-day focus rhythm chart",
      "Per-workspace and studio-wide SQLite session logging",
    ],
    shortcuts: ["Alt+P", "Alt+Shift+P"],
    aiContext:
      "Pomodoro and stopwatch focus timer with floating Alt+P drawer, StatusBar live badge, daily goal, and SQLite session history.",
  },
  quickActions: [
    {
      id: "open-quick-focus",
      moduleId: PLUGIN_ID,
      labelKey: "focusQuickTitle",
      descriptionKey: "focusQuickDesc",
      shortcut: "alt+p",
      icon: "timer",
      order: 26,
    },
  ],
  onQuickAction: (action) => {
    if (action.id === "open-quick-focus") {
      openFloatingFocus();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    const targetEl = e.target as HTMLElement | null;
    const inFloatingFocus = Boolean(targetEl?.closest('[data-floating-focus="true"]'));

    if (
      (!inInput || inFloatingFocus) &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyP" || e.key.toLowerCase() === "p")
    ) {
      e.preventDefault();
      if (e.shiftKey) {
        closeFloatingFocus();
        ctx.openPluginTab(PLUGIN_ID);
      } else {
        toggleFloatingFocus();
      }
      return true;
    }
    return false;
  },
  onActivate: (ctx) => {
    bindEvents();
    if (ctx?.activeWorkspaceId) {
      setFocusWorkspaceContext(ctx.activeWorkspaceId);
    }
    void hydrateFocus();
  },
  onDeactivate: () => {
    unsubWorkspace?.();
    unsubWorkspace = null;
    closeFloatingFocus();
    pauseFocusTimer();
  },
});
