import { getAtervesSdk } from "@aterves/plugin-sdk";
import { DevToolsPane } from "./DevToolsPane";

const PLUGIN_ID = "aterves.devtools";
const sdk = getAtervesSdk();

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.29",
  apiVersion: 1,
  name: "Dev Utility Belt",
  jpName: "å·¥å…·",
  category: "studio",
  order: 24,
  enabled: true,
  tab: {
    title: "Dev Tools",
    jpTitle: "å·¥å…·",
    titleKey: "devToolsTitle",
    icon: "wrench",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Dev Tools",
    jpLabel: "å·¥å…·",
    labelKey: "devToolsTitle",
    icon: "wrench",
    order: 60,
  },
  renderPane: ({ ctx }) => <DevToolsPane t={ctx.t} />,
  paletteCommands: (ctx) => [
    {
      id: "open-devtools",
      section: "navigation",
      label: "Dev Utility Belt",
      subLabel: ctx.bilingual ? "å·¥å…·" : undefined,
      keywords: ["devtools", "json", "yaml", "regex", "base64", "jwt", "uuid", "hash", "timestamp", "å·¥å…·"],
      shortcut: "alt+u",
      icon: "wrench",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  shortcutDocs: [{ keys: "Alt + U", action: "Dev Utility Belt", category: "studio" }],
  docs: {
    summary:
      "Offline developer & creator utilities: JSON/YAML formatter & tree, Regex tester, Base64/URL/JWT decoder, UUIDv7/Hash, and Timestamps.",
    capabilities: [
      "JSON/YAML formatter, minifier, converter, and interactive tree explorer",
      "Regex tester with live capture groups and replacement preview",
      "Base64/URL encoder, offline JWT inspector, UUIDv7/SHA hash generator, and multi-zone Timestamp converter",
    ],
    shortcuts: ["Alt+U"],
    aiContext:
      "Dev Utility Belt provides offline JSON/YAML, Regex, Base64/URL/JWT, UUIDv7/Hash, and Timestamp tools.",
  },
  onKeyDown: (e, inInput, ctx) => {
    if (inInput) return false;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === "u") {
      e.preventDefault();
      ctx.openPluginTab(PLUGIN_ID);
      return true;
    }
    return false;
  },
});
