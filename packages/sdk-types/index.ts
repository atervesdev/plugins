import type React from "react";
import type ReactDOM from "react-dom";

export type Locale = "en" | "ja";
export type DateFormatPreference = "system" | "mdy" | "dmy" | "ymd";
export type ModuleCategory = "workspace" | "editors" | "studio";
export type FileCategory =
  | "folder"
  | "image"
  | "video"
  | "audio"
  | "code"
  | "text"
  | "other";

export type Dictionary = Record<string, string>;

export interface WorkspaceEntry {
  id: string;
  name: string;
  jpLabel: string;
  path: string;
  memo: string;
  itemCount: number;
  isProjectFolder?: boolean;
  isGitRepo?: boolean;
  autoTagEnabled?: boolean;
  autoSortEnabled?: boolean;
  organizationMode?: "virtual" | "physical";
}

export interface MediaSpecs {
  format?: string | null;
  audio?: string | null;
  subtitleTracks?: string[];
  resolution?: string | null;
  codec: string;
  fps?: string | null;
  duration?: string | null;
  bitrate: string;
  sampleRate?: string | null;
}

export interface WorkspaceItem {
  id: string;
  index: string;
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  tags: string[];
  note: string;
  media?: MediaSpecs | null;
}

export interface WorkspaceTab {
  id: string;
  kind: string;
  workspaceId: string;
  pluginId?: string;
  pluginState?: unknown;
  item?: WorkspaceItem;
  dirty?: boolean;
  pinned?: boolean;
}

export interface ActiveModal {
  id: string;
  payload?: unknown;
}

export interface BackgroundJob {
  id: string;
  moduleId: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
}

export interface NotifyInput {
  id?: string;
  level?: "info" | "success" | "warning" | "error";
  category?: string;
  source?: string;
  title: string;
  message?: string;
  detail?: string;
  workspaceId?: string;
  dedupeKey?: string;
  sticky?: boolean;
  durationMs?: number;
  actions?: Array<{
    label: string;
    accent?: boolean;
    run: () => void | Promise<void>;
  }>;
}

export interface ContextAction {
  id: string;
  moduleId: string;
  label?: string;
  labelKey?: string;
  shortcut?: string;
  accent?: boolean;
  secondary?: boolean;
  target?: "item" | "background" | "both";
  minSelection?: number;
  maxSelection?: number;
  categories?: FileCategory[];
  extensions?: string[];
  excludeExtensions?: string[];
  group: "core" | "create" | "transfer" | "media" | "metadata" | "danger";
  when?: (ctx: ModuleRuntimeContext) => boolean;
  children?: ContextAction[];
}

export interface QuickAction {
  id: string;
  moduleId: string;
  label?: string;
  labelKey?: string;
  description?: string;
  descriptionKey?: string;
  shortcut?: string;
  icon?: string;
  accent?: boolean;
  order?: number;
}

export interface ModuleStatusBarDrawer {
  id: string;
  title: string;
  order?: number;
  isVisible?: (ctx: ModuleRuntimeContext) => boolean;
  renderPill: (
    ctx: ModuleRuntimeContext,
    state: { open: boolean; toggle: () => void }
  ) => React.ReactNode;
  badge?: (ctx: ModuleRuntimeContext) => string | number | null;
  render: (ctx: ModuleRuntimeContext, onClose: () => void) => React.ReactNode;
}

export interface ModuleInspectorAction {
  id: string;
  label: string;
  labelKey?: string;
  badge?: string;
  icon?: string;
  categories?: FileCategory[];
  extensions?: string[];
  accent?: boolean;
  order?: number;
  isVisible?: (item: WorkspaceItem, ctx: ModuleRuntimeContext) => boolean;
  onClick: (item: WorkspaceItem, ctx: ModuleRuntimeContext) => void | Promise<void>;
}

export interface PluginSettingsSection {
  id: string;
  page: "tools";
  tabLabel: string;
  tabJpLabel?: string;
  keywords?: string[];
  order?: number;
  render: (ctx: { bilingual: boolean }) => React.ReactNode;
}

export interface PluginPaletteCommand {
  id: string;
  label: string;
  subLabel?: string;
  keywords?: string[];
  badge?: string;
  shortcut?: string;
  icon?: string;
  section?: "commands" | "navigation";
  run: () => void | Promise<void>;
}

export interface PluginShortcutDoc {
  keys: string;
  action: string;
  category?: "navigation" | "search" | "files" | "studio";
}

export interface PluginAiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (
    args: Record<string, unknown>,
    ctx: { activeWorkspaceId: string }
  ) => Promise<{ ok: boolean; summary: string; data?: unknown }>;
}

export interface PluginHomeWidget {
  id: string;
  title: string;
  order?: number;
  render: (props: {
    activeWorkspaceId: string;
    activeWorkspaceName: string;
    openPluginTab: (pluginId: string, state?: unknown) => void;
  }) => React.ReactNode;
}

export interface PluginSearchHit {
  id: string;
  pluginId: string;
  kindLabel: string;
  title: string;
  subtitle: string;
  snippet?: string;
  score: number;
  tags?: string[];
  onOpen?: () => void;
}

export interface ExplorerFileBadge {
  label: string;
  title?: string;
  tone?: "accent" | "warning" | "muted";
}

export interface ExplorerBanner {
  id: string;
  title: string;
  badge?: string;
  subtitle?: string;
  tone?: "warning" | "info" | "accent";
  actionLabel?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export interface ModuleRuntimeContext {
  screen?: "onboarding" | "workspace" | "settings";
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  currentFullPath: string;
  rootDir?: string | null;
  workspaces: WorkspaceEntry[];
  items: WorkspaceItem[];
  selectedId: string | null;
  selectedIds: string[];
  activePluginId?: string | null;
  isPluginOpen?: (pluginId: string) => boolean;
  activeModal: ActiveModal | null;
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  city?: string;
  currency?: string;
  dateFormat?: DateFormatPreference;
  selectWorkspace: (id: string) => void;
  refreshWorkspace: () => Promise<void>;
  refreshWorkspaces?: () => Promise<void>;
  openWorkspaceRelPath: (relPath: string) => void;
  navigateToDir: (relDir: string) => void;
  openMoodboard: () => void;
  addQuickNote: (title: string, content: string, color?: string) => Promise<unknown>;
  openPluginTab: (pluginId: string, state?: unknown) => void;
  openFilePath?: (filePath: string, workspaceId?: string) => void;
  openSettings?: (tab?: string, subTab?: string) => void;
  bumpLibrary?: () => void;
  openModal: (id: string, payload?: unknown) => void;
  closeModal: () => void;
  reportJob: (job: BackgroundJob | null) => void;
  notify: (input: NotifyInput) => void;
  events: PluginEventBus;
}

export interface AtervesPlugin {
  id: string;
  code: string;
  apiVersion?: number;
  name: string;
  jpName: string;
  version?: string;
  author?: string;
  category?: ModuleCategory;
  order?: number;
  enabled: boolean;
  tab?: {
    title: string;
    jpTitle?: string;
    titleKey?: string;
    icon: string;
    singleton?: boolean;
  };
  sidebar?: {
    section: "pillars" | "workspace" | "tools" | "system";
    label: string;
    jpLabel?: string;
    labelKey?: string;
    icon: string;
    order?: number;
  };
  titleBarActions?: Array<{
    id: string;
    order?: number;
    render: (ctx: ModuleRuntimeContext) => React.ReactNode;
  }>;
  statusBarItems?: Array<{
    id: string;
    align: "left" | "right";
    order?: number;
    render: (ctx: ModuleRuntimeContext) => React.ReactNode;
  }>;
  statusBarDrawers?: ModuleStatusBarDrawer[];
  inspectorActions?: ModuleInspectorAction[];
  settingsSections?: PluginSettingsSection[];
  renderPane?: (props: {
    ctx: ModuleRuntimeContext;
    tab: WorkspaceTab;
    isActive: boolean;
    onClose: () => void;
  }) => React.ReactNode;
  renderModal?: (ctx: ModuleRuntimeContext) => React.ReactNode;
  renderOverlay?: (ctx: ModuleRuntimeContext) => React.ReactNode;
  paletteCommands?: (ctx: ModuleRuntimeContext) => PluginPaletteCommand[];
  shortcutDocs?: PluginShortcutDoc[];
  aiTools?: PluginAiToolDefinition[];
  homeWidgets?: PluginHomeWidget[];
  protocolHandlers?: string[];
  fileHandlers?: string[];
  onExternalOpen?: (
    payload:
      | { kind: "uri"; scheme: string; value: string }
      | { kind: "file"; ext: string; path: string },
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  searchProvider?: (
    query: string,
    opts: { activeWorkspaceId: string; scopeAll: boolean }
  ) => Promise<PluginSearchHit[]>;
  contextActions?: ContextAction[];
  quickActions?: QuickAction[];
  onAction?: (
    action: ContextAction,
    item: WorkspaceItem | null,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  onQuickAction?: (
    action: QuickAction,
    ctx: ModuleRuntimeContext
  ) => void | Promise<void>;
  onKeyDown?: (
    e: KeyboardEvent,
    inInput: boolean,
    ctx: ModuleRuntimeContext
  ) => boolean | void;
  onActivate?: (ctx?: ModuleRuntimeContext) => void | Promise<void>;
  onDeactivate?: () => void | Promise<void>;
  docs?: {
    summary: string;
    capabilities: string[];
    shortcuts?: string[];
    aiContext: string;
  };
}

export interface PluginDbExecResult {
  rowsAffected: number;
  lastInsertRowid: number;
}

export interface PluginDbStatement {
  sql: string;
  params?: unknown[];
}

export interface PluginEventBus {
  on: (event: string, handler: (payload?: unknown) => void) => () => void;
  emit: (event: string, payload?: unknown) => void;
}

export interface PluginDialogFilter {
  name: string;
  extensions: string[];
}

export interface PluginDialogReadResult {
  path: string;
  name: string;
  content: string;
}

export interface PluginDialogSaveResult {
  path: string;
  sizeBytes: number;
}

export interface PluginNetFetchResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
}

export interface PluginWalkedFile {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modifiedUnix: number;
  modified: string;
}

export interface PluginWalkWorkspaceResult {
  totalFolders: number;
  files: PluginWalkedFile[];
}

export interface PluginDirEntry {
  name: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
}

export interface PluginPathStat {
  exists: boolean;
  isFile: boolean;
  isDir: boolean;
  sizeBytes: number;
}

export interface PluginWriteUniqueResult {
  relPath: string;
  fullPath: string;
}

export interface PluginProcessCwd {
  mode: "none" | "workspace" | "workspacesRoot" | "binaryDir";
  workspaceId?: string;
  relDir?: string;
  enclosingMarker?: string;
}

export interface PluginProcessExecResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  binaryFound: boolean;
}

export interface MediaToolsStatus {
  ffmpegFound: boolean;
  ffmpegPath: string;
  ffmpegVersion: string;
  ffprobeFound: boolean;
  ffprobePath: string;
  ytDlpFound: boolean;
  ytDlpPath: string;
  ytDlpVersion: string;
  waifu2xFound: boolean;
  waifu2xPath: string;
  waifu2xModels: string[];
}

export interface PluginBinariesInfo {
  tools: MediaToolsStatus;
  waifu2xDir: string | null;
}

export interface JobProgressPayload {
  id: string;
  targetFile: string;
  outputPath: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string | null;
}

export interface ProbeResult {
  media: MediaSpecs;
  durationSec: number | null;
  subtitleStreams: Array<{
    streamIndex: number;
    codec: string;
    language: string;
    title: string;
  }>;
}

export interface DiffResult {
  unified: Array<{
    kind: "equal" | "add" | "del";
    leftLine: number | null;
    rightLine: number | null;
    text: string;
  }>;
  split: Array<{
    leftNum: number | null;
    leftText: string;
    leftKind: "equal" | "add" | "del" | "empty";
    rightNum: number | null;
    rightText: string;
    rightKind: "equal" | "add" | "del" | "empty";
  }>;
  added: number;
  removed: number;
  unchanged: number;
}

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: "xs" | "sm" | "md";
  mono?: boolean;
}

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  mono?: boolean;
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "accent" | "outline" | "ghost" | "danger" | "icon";
  size?: "xs" | "sm" | "md" | "lg";
}

export interface ModalProps {
  title: string;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  overflowHidden?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  disabled?: boolean;
}

export interface DropdownProps<T extends string = string> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  icon?: React.ReactNode;
  prefix?: string;
  placeholder?: string;
  activeHighlight?: boolean;
  align?: "left" | "right";
  size?: "xs" | "sm" | "md" | "lg";
  variant?: "toolbar" | "field";
  fullWidth?: boolean;
  mono?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
}

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md";
  label?: React.ReactNode;
  description?: React.ReactNode;
  indeterminate?: boolean;
  boxClassName?: string;
}

export interface SliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md";
}

export interface BadgeProps {
  children: React.ReactNode;
  tone?: "neutral" | "accent";
  mono?: boolean;
  className?: string;
}

export interface SegmentedButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean;
  tone?: "ink" | "accent" | "accent-solid" | "accent-outline";
  size?: "xs" | "sm" | "md";
  mono?: boolean;
}

export interface SectionLabelProps {
  children: React.ReactNode;
  bilingualSub?: string;
  as?: "div" | "span" | "label";
  htmlFor?: string;
  className?: string;
}

export interface OsAssociationStatus {
  magnetRegistered: boolean;
  torrentRegistered: boolean;
  supported: boolean;
}

export interface AtervesHostSdk {
  apiVersion: 1;
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  jsxRuntime: {
    jsx: (...args: unknown[]) => React.ReactElement;
    jsxs: (...args: unknown[]) => React.ReactElement;
    Fragment: typeof React.Fragment;
  };
  ui: {
    cn: (...parts: unknown[]) => string;
    Button: React.ForwardRefExoticComponent<
      ButtonProps & React.RefAttributes<HTMLButtonElement>
    >;
    Modal: React.ComponentType<ModalProps>;
    Input: React.ForwardRefExoticComponent<
      InputProps & React.RefAttributes<HTMLInputElement>
    >;
    Textarea: React.ForwardRefExoticComponent<
      TextareaProps & React.RefAttributes<HTMLTextAreaElement>
    >;
    SectionLabel: React.ComponentType<SectionLabelProps>;
    SegmentedButton: React.ComponentType<SegmentedButtonProps>;
    Badge: React.ComponentType<BadgeProps>;
    Kbd: React.ComponentType<{ children: React.ReactNode; className?: string }>;
    Dropdown: <T extends string = string>(
      props: DropdownProps<T>
    ) => React.ReactElement;
    Checkbox: React.ForwardRefExoticComponent<
      CheckboxProps & React.RefAttributes<HTMLInputElement>
    >;
    Slider: React.ForwardRefExoticComponent<
      SliderProps & React.RefAttributes<HTMLInputElement>
    >;
  };
  components: {
    ZineKanjiStamp: React.ComponentType<{
      kanji: string;
      label?: string;
      showSlash?: boolean;
      className?: string;
    }>;
  };
  icons: {
    resolvePluginIcon: (
      name?: string
    ) => React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  };
  definePlugin: (plugin: AtervesPlugin) => AtervesPlugin;
  runtime: {
    isTauri: () => boolean;
    convertFileSrc: (filePath: string, protocol?: string) => string;
    isPluginEnabled: (pluginId: string) => boolean;
  };
  notifications: {
    notify: (input: NotifyInput) => unknown;
    info: (title: string, opts?: Omit<NotifyInput, "title" | "level">) => unknown;
    success: (title: string, opts?: Omit<NotifyInput, "title" | "level">) => unknown;
    warning: (title: string, opts?: Omit<NotifyInput, "title" | "level">) => unknown;
    error: (title: string, err?: unknown, opts?: Omit<NotifyInput, "title" | "level">) => unknown;
  };
  dialogs: {
    open: (opts?: Record<string, unknown>) => Promise<string | string[] | null>;
    save: (opts?: Record<string, unknown>) => Promise<string | null>;
    openTextFile: (
      pluginId: string,
      opts?: { title?: string; filters?: PluginDialogFilter[] }
    ) => Promise<PluginDialogReadResult | null>;
    saveTextFile: (
      pluginId: string,
      content: string,
      opts?: { title?: string; defaultName?: string; filters?: PluginDialogFilter[] }
    ) => Promise<PluginDialogSaveResult | null>;
  };
  clipboard: {
    writeText: (text: string) => Promise<void>;
  };
  formatting: {
    formatUserDateTime: (value: Date | number, withTime?: boolean) => string;
    formatDateTime: (
      value: Date | number,
      locale: Locale,
      city: string,
      dateFormat: DateFormatPreference,
      withTime?: boolean
    ) => string;
    timeZoneForCity: (city: string) => string;
  };
  regional: {
    REGIONAL_CURRENCIES: ReadonlyArray<{ code: string; name: string; symbol: string }>;
    isCurrencyPreference: (val: unknown) => val is string;
    REGIONAL_CITIES: ReadonlyArray<{ id: string; name: string; timezone: string; countryCode: string }>;
    isCityPreference: (val: unknown) => val is string;
  };
  currency: {
    fetchRates: (forceRefresh?: boolean) => Promise<{
      base: string;
      rates: Record<string, number>;
      timeLastUpdateUtc: string;
      fetchedAt: number;
    }>;
  };
  workspace: {
    listMoodboards: (workspaceId: string) => Promise<Array<{ id: string; name: string }>>;
    addMoodboardTextItem: (
      boardId: string,
      kind: "note" | "heading" | "link",
      title: string,
      content: string,
      x: number,
      y: number,
      width?: number,
      height?: number,
      options?: { metaJson?: string; id?: string; zIndex?: number }
    ) => Promise<unknown>;
    flickToAshtray: (workspaceId: string, relPath: string) => Promise<unknown>;
    registerClonedDir: (pluginId: string, folderName: string) => Promise<WorkspaceEntry>;
  };
  utils: {
    computeLineDiff: (leftRaw: string, rightRaw: string, ignoreWhitespace?: boolean) => DiffResult;
    formatUnifiedPatch: (
      leftLabel: string,
      rightLabel: string,
      unified: DiffResult["unified"]
    ) => string;
  };
  net: {
    fetchText: (
      pluginId: string,
      url: string,
      opts?: { timeoutMs?: number }
    ) => Promise<PluginNetFetchResponse>;
  };
  process: {
    exec: (
      pluginId: string,
      tool: string,
      args: string[],
      cwd?: PluginProcessCwd
    ) => Promise<PluginProcessExecResult>;
    spawnStream: (
      pluginId: string,
      tool: string,
      args: string[],
      handlers: {
        onStdoutLine?: (line: string) => void;
        onStderrLine?: (line: string) => void;
      },
      opts?: { cwd?: PluginProcessCwd; splitCr?: boolean }
    ) => Promise<{ success: boolean; exitCode: number; errorMessage?: string }>;
    getBinariesInfo: (pluginId: string) => Promise<PluginBinariesInfo>;
    siblingOutputPath: (
      pluginId: string,
      inputPath: string,
      outputFilename: string,
      forceUnique?: boolean
    ) => Promise<string>;
    fileSize: (pluginId: string, path: string) => Promise<number | null>;
    tempFilePath: (pluginId: string, filename: string) => Promise<string>;
    removeTempFile: (pluginId: string, filename: string) => Promise<void>;
  };
  shell: {
    openExternal: (pluginId: string, url: string) => Promise<void>;
    openTerminal: (
      pluginId: string,
      workspaceId: string,
      tool: string,
      args: string[],
      opts?: { relDir?: string; enclosingMarker?: string }
    ) => Promise<string>;
  };
  jobs: {
    emit: (pluginId: string, event: JobProgressPayload) => Promise<void>;
  };
  media: {
    probe: (fileId: string, path: string) => Promise<ProbeResult | null>;
    checkTools: () => Promise<MediaToolsStatus>;
  };
  explorer: {
    setFileBadges: (
      pluginId: string,
      workspaceId: string,
      badges: Record<string, ExplorerFileBadge>
    ) => void;
    setBanner: (
      pluginId: string,
      workspaceId: string,
      banner: ExplorerBanner | null
    ) => void;
    clear: (pluginId: string) => void;
  };
  events: PluginEventBus;
  sidecar: {
    start: (pluginId: string, name: string, args?: string[]) => Promise<void>;
    send: (pluginId: string, name: string, line: string) => Promise<void>;
    stop: (pluginId: string, name: string) => Promise<void>;
    onEvent: (
      pluginId: string,
      name: string,
      handler: (ev: {
        pluginId: string;
        sidecar: string;
        kind: "stdout" | "stderr" | "exit" | "error";
        line?: string;
        exitCode?: number;
        message?: string;
      }) => void
    ) => () => void;
  };
  os: {
    getAssociationStatus: () => Promise<{
      magnetRegistered: boolean;
      torrentRegistered: boolean;
      supported: boolean;
    }>;
    setMagnetAssociation: (enabled: boolean) => Promise<{
      magnetRegistered: boolean;
      torrentRegistered: boolean;
      supported: boolean;
    }>;
    setTorrentAssociation: (enabled: boolean) => Promise<{
      magnetRegistered: boolean;
      torrentRegistered: boolean;
      supported: boolean;
    }>;
  };
  createPluginStorage: (pluginId: string) => {
    get: <T = unknown>(key: string) => Promise<T | null>;
    set: (key: string, value: unknown) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  createPluginDataFs: (pluginId: string) => {
    readText: (relPath: string) => Promise<string>;
    writeText: (relPath: string, content: string) => Promise<void>;
    readBytes: (relPath: string) => Promise<Uint8Array>;
    writeBytes: (relPath: string, data: Uint8Array) => Promise<void>;
    remove: (relPath: string) => Promise<void>;
    list: (relDir?: string) => Promise<string[]>;
  };
  createPluginDir: (pluginId: string) => {
    getRoot: () => Promise<string>;
    listDir: (relDir?: string) => Promise<PluginDirEntry[]>;
    stat: (relPath: string) => Promise<PluginPathStat>;
    mkdir: (relDir: string) => Promise<string>;
    move: (fromRel: string, toRel: string) => Promise<void>;
    pickCustomRoot: (title?: string) => Promise<string | null>;
    open: (relPath?: string) => Promise<void>;
    reveal: (relPath?: string) => Promise<void>;
  };
  createPluginDb: (pluginId: string) => {
    execute: (sql: string, params?: unknown[]) => Promise<PluginDbExecResult>;
    query: <T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
      params?: unknown[]
    ) => Promise<T[]>;
    transaction: (statements: PluginDbStatement[]) => Promise<PluginDbExecResult[]>;
  };
  createPluginFs: (pluginId: string) => {
    readText: (workspaceId: string, relPath: string) => Promise<string>;
    writeText: (workspaceId: string, relPath: string, content: string) => Promise<void>;
    readBytes: (workspaceId: string, relPath: string) => Promise<Uint8Array>;
    writeBytes: (workspaceId: string, relPath: string, data: Uint8Array) => Promise<void>;
    walkWorkspace: (
      workspaceId: string,
      opts?: { includeIgnored?: boolean; maxDepth?: number; maxFiles?: number }
    ) => Promise<PluginWalkWorkspaceResult>;
    hashFiles: (
      workspaceId: string,
      relPaths: string[],
      opts?: { maxBytes?: number }
    ) => Promise<Record<string, string>>;
    listDir: (workspaceId: string, relDir?: string) => Promise<PluginDirEntry[]>;
    stat: (workspaceId: string, relPath: string) => Promise<PluginPathStat>;
    findEnclosing: (
      workspaceId: string,
      marker: string,
      relDir?: string
    ) => Promise<string | null>;
    writeUniqueText: (
      workspaceId: string,
      filename: string,
      content: string,
      opts?: { relDir?: string; fallbackStem?: string }
    ) => Promise<PluginWriteUniqueResult>;
    resolvePath: (
      workspaceId: string,
      relPath?: string,
      opts?: { createDir?: boolean }
    ) => Promise<string>;
  };
}

export function getAtervesSdk(): AtervesHostSdk {
  const sdk = (window as unknown as { __ATERVES_SDK__?: AtervesHostSdk }).__ATERVES_SDK__;
  if (!sdk) {
    throw new Error("Aterves Host SDK (`window.__ATERVES_SDK__`) is not initialized.");
  }
  return sdk;
}

export function generateId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
