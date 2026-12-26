import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  createColorPalette,
  rewriteMovedSourceFile,
  type ColorSwatchEntry,
} from "./api";
import { SwatchesPane } from "./SwatchesPane";

const PLUGIN_ID = "aterves.swatches";
const sdk = getAtervesSdk();

let unsubSavePalette: (() => void) | null = null;
let unsubFileMoved: (() => void) | null = null;

function bindEvents() {
  if (!unsubSavePalette) {
    unsubSavePalette = sdk.events.on("swatches:save-palette", (payload) => {
      const input = payload as
        | {
            workspaceId: string;
            name: string;
            sourceFile?: string;
            swatches: ColorSwatchEntry[];
            note?: string;
          }
        | undefined;
      if (!input?.workspaceId || !Array.isArray(input.swatches)) return;
      void createColorPalette(input).catch((err) =>
        sdk.notifications.error("Failed to save color palette", err, {
          source: "Swatches",
        })
      );
    });
  }
  if (!unsubFileMoved) {
    unsubFileMoved = sdk.events.on("workspace:file-moved", (payload) => {
      const p = payload as
        | {
            oldWorkspaceId: string;
            oldRelPath: string;
            newRelPath: string;
            oldAbsPath: string;
            newAbsPath: string;
          }
        | undefined;
      if (!p?.oldRelPath) return;
      void rewriteMovedSourceFile(p).catch(() => {});
    });
  }
}

bindEvents();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.27",
  apiVersion: 1,
  name: "Swatch Vault",
  jpName: "è‰²å½©",
  category: "studio",
  order: 22,
  enabled: true,
  tab: {
    title: "Swatches",
    jpTitle: "è‰²å½©",
    titleKey: "swatchesTitle",
    icon: "palette",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Swatches",
    jpLabel: "è‰²å½©",
    labelKey: "swatchesTitle",
    icon: "palette",
    order: 20,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <SwatchesPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onOpenMoodboard={ctx.openMoodboard}
      />
    ) : null,
  paletteCommands: (ctx) => [
    {
      id: "open-swatches",
      section: "navigation",
      label: "Color Swatch Vault",
      subLabel: ctx.bilingual ? "è‰²å½©" : undefined,
      keywords: ["swatches", "color", "palette", "oklch", "wcag", "tailwind", "css", "è‰²å½©"],
      icon: "palette",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  onActivate: () => bindEvents(),
  onDeactivate: () => {
    unsubSavePalette?.();
    unsubSavePalette = null;
    unsubFileMoved?.();
    unsubFileMoved = null;
  },
  docs: {
    summary:
      "Save extracted color palettes per workspace, inspect HEX/RGB/OKLCH, check WCAG contrast, and export CSS/Tailwind tokens.",
    capabilities: [
      "Store color palettes per workspace (including saved palettes from Image Editor)",
      "Inspect & copy HEX, RGB, and OKLCH values plus CSS & Tailwind @theme blocks",
      "Built-in WCAG AA/AAA contrast checker and one-click drop onto Moodboard",
    ],
    aiContext:
      "Swatch Vault stores color palettes with HEX/RGB/OKLCH values, WCAG contrast checks, and CSS/Tailwind token export.",
  },
});
