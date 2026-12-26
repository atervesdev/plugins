import { useSyncExternalStore } from "react";
import { ArrowUpRight, Calculator } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { CalculatorPane } from "./CalculatorPane";
import { FloatingCalculator } from "./FloatingCalculator";
import {
  closeFloatingCalculator,
  getCalculatorState,
  hydrateCalculator,
  openFloatingCalculator,
  subscribeCalculator,
  toggleFloatingCalculator,
} from "./store";

const PLUGIN_ID = "aterves.calculator";
const sdk = getAtervesSdk();

hydrateCalculator();

function CalculatorTitleBarButton({ title }: { title: string }) {
  const open = useSyncExternalStore(subscribeCalculator, getCalculatorState).floatingOpen;
  return (
    <button
      onClick={toggleFloatingCalculator}
      className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
      style={{ color: open ? "var(--accent)" : "var(--ink-muted)" }}
      title={`${title} (Alt+C)`}
      aria-label={title}
    >
      <Calculator className="w-3.5 h-3.5 stroke-[1.3]" />
    </button>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.16",
  apiVersion: 1,
  order: 16,
  category: "studio",
  name: "Calculator",
  jpName: "é›»å“",
  enabled: true,
  tab: {
    title: "Calculator",
    jpTitle: "é›»å“",
    titleKey: "calcTitle",
    icon: "calculator",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Calculator",
    jpLabel: "é›»å“",
    labelKey: "calcTitle",
    icon: "calculator",
    order: 10,
  },
  titleBarActions: [
    {
      id: "calculator:toggle-floating",
      order: 20,
      render: (ctx) => <CalculatorTitleBarButton title={ctx.t.calcQuickTitle || "Quick Calculator"} />,
    },
  ],
  renderPane: ({ ctx }) => (
    <CalculatorPane
      t={ctx.t}
      locale={ctx.locale}
      bilingual={ctx.bilingual}
      onSaveToNote={async (title, content) => {
        await ctx.addQuickNote(title, content);
      }}
    />
  ),
  renderOverlay: (ctx) => (
    <FloatingCalculator
      t={ctx.t}
      bilingual={ctx.bilingual}
      onOpenFullPage={() => ctx.openPluginTab(PLUGIN_ID)}
    />
  ),
  paletteCommands: (ctx) => [
    {
      id: "quick-calculator",
      section: "commands",
      label: ctx.t.calcQuickTitle || "Quick Calculator",
      subLabel: ctx.t.calcQuickDesc || "Toggle floating quick calculator",
      keywords: ["calc", "calculator", "math", "float", "é›»å“", "è¨ˆç®—"],
      shortcut: "alt+c",
      icon: "calculator",
      run: () => openFloatingCalculator(),
    },
    {
      id: "open-calculator",
      section: "navigation",
      label: ctx.t.calcTitle || "Calculator",
      subLabel: ctx.bilingual ? "é›»å“" : undefined,
      keywords: ["calculator", "scratchpad", "scientific", "graph", "converter", "hex", "é›»å“"],
      shortcut: "Alt+Shift+C",
      icon: "calculator",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  shortcutDocs: [
    { keys: "Alt + C", action: "Floating Quick Calculator", category: "studio" },
    { keys: "Alt + Shift + C", action: "Calculator & Scratchpad", category: "studio" },
  ],
  homeWidgets: [
    {
      id: "quick-calculator",
      title: "Quick Calculator",
      order: 10,
      render: ({ openPluginTab }) => (
        <div className="relative">
          <button
            type="button"
            onClick={() => openFloatingCalculator()}
            className="w-full pl-5 pr-11 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Calculator className="w-3.5 h-3.5 stroke-[1.35] shrink-0" style={{ color: "var(--accent)" }} />
              <div className="min-w-0">
                <div className="aterves-title text-[12px] truncate" style={{ color: "var(--ink-primary)" }}>
                  Quick Calculator
                </div>
                <div className="font-mono-tech text-[9.5px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
                  QUICK WINDOW Â· MATH
                </div>
              </div>
            </div>
            <kbd className="font-mono-tech text-[9.5px] px-1.5 py-0.5 border" style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}>
              Alt+C
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => openPluginTab(PLUGIN_ID)}
            title="Open Calculator tab (Alt+Shift+C)"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
          </button>
        </div>
      ),
    },
  ],
  docs: {
    summary:
      "Dual-mode studio calculator: floating Alt+C quick window plus a full math workspace with multi-line scratchpad, scientific mode, 2D grapher, programmer bitwise grid, and unit/media converters.",
    capabilities: [
      "Floating non-blocking quick calculator accessible over any tab via TitleBar or Alt+C",
      "Full Calculator tab with Soulver-style multi-line variable scratchpad & Notes export",
      "Scientific calculator with trig/hyperbolic/combinatorics, memory registers, and shared history tape",
      "Interactive 2D function grapher (pan, zoom, multi-curve crosshair) and programmer/unit/media converters",
    ],
    shortcuts: ["Alt+C", "Alt+Shift+C"],
    aiContext:
      "Dual-mode calculator with floating Alt+C quick window and full workspace tab (variable scratchpad, scientific math, 2D graphing, programmer bitwise, unit & media converters).",
  },
  quickActions: [
    {
      id: "open-quick-calculator",
      moduleId: PLUGIN_ID,
      labelKey: "calcQuickTitle",
      descriptionKey: "calcQuickDesc",
      shortcut: "alt+c",
      icon: "calculator",
      accent: false,
      order: 25,
    },
  ],
  onQuickAction: (action) => {
    if (action.id === "open-quick-calculator") {
      openFloatingCalculator();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    const targetEl = e.target as HTMLElement | null;
    const inFloatingCalc = Boolean(targetEl?.closest('[data-floating-calc="true"]'));

    if (
      (!inInput || inFloatingCalc) &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyC" || e.key.toLowerCase() === "c")
    ) {
      e.preventDefault();
      if (e.shiftKey) {
        closeFloatingCalculator();
        ctx.openPluginTab(PLUGIN_ID);
      } else {
        toggleFloatingCalculator();
      }
      return true;
    }
    return false;
  },
  onActivate: () => {
    hydrateCalculator();
  },
});
