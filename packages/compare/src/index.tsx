import { getAtervesSdk, type WorkspaceItem } from "@aterves/plugin-sdk";
import { ComparePane } from "./ComparePane";
import { setCompareItems, setCompareSlot } from "./store";

const PLUGIN_ID = "aterves.compare";
const sdk = getAtervesSdk();

let unsubCompareOpen: (() => void) | null = null;

function ensureEventListener() {
  if (unsubCompareOpen) return;
  unsubCompareOpen = sdk.events.on("compare:open", (payload) => {
    const data = payload as { left?: WorkspaceItem | null; right?: WorkspaceItem | null } | undefined;
    if (!data) return;
    setCompareItems(data.left ?? null, data.right ?? null);
  });
}

ensureEventListener();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.22",
  apiVersion: 1,
  name: "Compare / Diff",
  jpName: "å·®åˆ†æ¯”è¼ƒ",
  category: "editors",
  order: 12,
  enabled: true,
  tab: {
    title: "Compare / Diff",
    jpTitle: "å·®åˆ†æ¯”è¼ƒ",
    titleKey: "compareTitle",
    icon: "git-compare",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Compare",
    jpLabel: "å·®åˆ†æ¯”è¼ƒ",
    labelKey: "compareTitle",
    icon: "git-compare",
    order: 30,
  },
  renderPane: ({ ctx }) => (
    <ComparePane
      t={ctx.t}
      workspaceId={ctx.activeWorkspaceId}
      items={ctx.items}
    />
  ),
  paletteCommands: (ctx) => [
    {
      id: "open-compare",
      section: "navigation",
      label: "Compare / Diff",
      subLabel: ctx.bilingual ? "å·®åˆ†æ¯”è¼ƒ" : undefined,
      keywords: ["compare", "diff", "before", "after", "slider", "patch", "å·®åˆ†"],
      icon: "git-compare",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  onActivate: () => {
    ensureEventListener();
  },
  onDeactivate: () => {
    unsubCompareOpen?.();
    unsubCompareOpen = null;
  },
  docs: {
    summary: "Side-by-side text/code diff and interactive before/after image comparison.",
    capabilities: [
      "Split and unified line diffs with ignore-whitespace and patch copy",
      "Interactive before/after image drag slider, side-by-side, and onion-skin blend",
      "Right-click 2 selected files in Explorer to compare immediately",
    ],
    aiContext:
      "Compare/Diff compares two text/code files (split/unified diff) or two images (before/after slider).",
  },
  contextActions: [
    {
      id: "compare-selected",
      moduleId: PLUGIN_ID,
      label: "Compare / Diff",
      target: "item",
      categories: ["code", "text", "image"],
      secondary: true,
      group: "media",
    },
  ],
  onAction: (action, item, ctx) => {
    if (action.id !== "compare-selected" || !item) return;
    const selected = ctx.items.filter(
      (it) => ctx.selectedIds.includes(it.id) && it.category !== "folder"
    );
    if (selected.length >= 2) {
      setCompareItems(selected[0], selected[1]);
    } else {
      setCompareSlot("left", item);
    }
    ctx.openPluginTab(PLUGIN_ID);
  },
});
