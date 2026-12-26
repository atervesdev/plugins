import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  deleteFocusSession,
  listFocusSessions,
  recordFocusSession,
  type FocusMode,
  type FocusSession,
} from "./api";

const PLUGIN_ID = "aterves.focus";
const sdk = getAtervesSdk();
const storage = sdk.createPluginStorage(PLUGIN_ID);

export const FOCUS_PRESETS: Record<
  Exclude<FocusMode, "stopwatch">,
  { label: string; jp: string; minutes: number }
> = {
  focus: { label: "Focus", jp: "集中", minutes: 25 },
  deep: { label: "Deep", jp: "没頭", minutes: 50 },
  short: { label: "Short Break", jp: "小休", minutes: 5 },
  long: { label: "Long Break", jp: "長休", minutes: 15 },
};

export interface FocusTimerState {
  floatingOpen: boolean;
  mode: FocusMode;
  targetSec: number;
  elapsedSec: number;
  running: boolean;
  label: string;
  soundEnabled: boolean;
  dailyGoalMinutes: number;
  activeWorkspaceId: string;
  sessions: FocusSession[];
  hydrated: boolean;
  sessionStartedAt: number | null;
}

const KV_GOAL_KEY = "dailyGoal";
const KV_SOUND_KEY = "soundEnabled";

function clampDailyGoal(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 15 && n <= 720 ? Math.round(n) : null;
}

let state: FocusTimerState = {
  floatingOpen: false,
  mode: "focus",
  targetSec: 25 * 60,
  elapsedSec: 0,
  running: false,
  label: "",
  soundEnabled: true,
  dailyGoalMinutes: 120,
  activeWorkspaceId: "",
  sessions: [],
  hydrated: false,
  sessionStartedAt: null,
};

let tickHandle: number | null = null;
let lastTickMs = 0;
let prefsHydrated = false;
const listeners = new Set<() => void>();

function emit() {
  state = { ...state };
  listeners.forEach((fn) => fn());
}

export function subscribeFocus(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getFocusState(): FocusTimerState {
  return state;
}

export async function hydrateFocus(): Promise<void> {
  if (prefsHydrated) return;
  prefsHydrated = true;
  try {
    const [rawGoal, rawSound] = await Promise.all([
      storage.get<number>(KV_GOAL_KEY),
      storage.get<boolean>(KV_SOUND_KEY),
    ]);
    let changed = false;
    const goal = clampDailyGoal(rawGoal);
    if (goal !== null && state.dailyGoalMinutes !== goal) {
      state.dailyGoalMinutes = goal;
      changed = true;
    }
    if (typeof rawSound === "boolean" && state.soundEnabled !== rawSound) {
      state.soundEnabled = rawSound;
      changed = true;
    }
    if (changed) emit();
  } catch {
    // ignore storage read failure
  }
}

/** Synthesize a quiet warm studio chime using Web Audio API (no external audio assets). */
export function playZenChime(): void {
  if (!state.soundEnabled) return;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const now = ctx.currentTime;
    const freqs = [528, 792];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 1.4);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 2000);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export async function refreshFocusSessions(): Promise<void> {
  try {
    const sessions = await listFocusSessions(undefined, 250);
    state.sessions = sessions;
    state.hydrated = true;
    emit();
  } catch (err) {
    console.error("Failed to load focus sessions:", err);
    sdk.notifications.error("Failed to load focus sessions", err, {
      category: "focus",
      source: "Focus Timer",
    });
  }
}

export function setFocusWorkspaceContext(workspaceId: string): void {
  if (state.activeWorkspaceId !== workspaceId) {
    state.activeWorkspaceId = workspaceId;
    emit();
  }
}

export function openFloatingFocus(): void {
  state.floatingOpen = true;
  void hydrateFocus();
  if (!state.hydrated) void refreshFocusSessions();
  emit();
}

export function closeFloatingFocus(): void {
  state.floatingOpen = false;
  emit();
}

export function toggleFloatingFocus(): void {
  state.floatingOpen = !state.floatingOpen;
  if (state.floatingOpen) {
    void hydrateFocus();
    if (!state.hydrated) void refreshFocusSessions();
  }
  emit();
}

export function setFocusLabel(label: string): void {
  state.label = label;
  emit();
}

export function setFocusSoundEnabled(enabled: boolean): void {
  state.soundEnabled = enabled;
  void storage.set(KV_SOUND_KEY, enabled).catch(() => {});
  emit();
}

export function setFocusDailyGoal(minutes: number): void {
  const clamped = Math.max(15, Math.min(720, Math.round(minutes)));
  state.dailyGoalMinutes = clamped;
  void storage.set(KV_GOAL_KEY, clamped).catch(() => {});
  emit();
}

function stopTicker() {
  if (tickHandle !== null) {
    window.clearInterval(tickHandle);
    tickHandle = null;
  }
}

async function finalizeCurrentSession(completed: boolean): Promise<void> {
  const sec = Math.floor(state.elapsedSec);
  if (sec < 10) return;
  const now = Math.floor(Date.now() / 1000);
  try {
    const saved = await recordFocusSession({
      workspaceId: state.activeWorkspaceId,
      mode: state.mode,
      label:
        state.label.trim() ||
        (state.mode === "stopwatch" ? "Stopwatch" : FOCUS_PRESETS[state.mode].label),
      durationSec: state.mode === "stopwatch" ? sec : state.targetSec,
      completedSec: sec,
      completed,
      startedAt: state.sessionStartedAt ?? now - sec,
      endedAt: now,
    });
    state.sessions = [saved, ...state.sessions];
    emit();
  } catch (err) {
    console.error("Failed to record focus session:", err);
    sdk.notifications.error("Failed to record focus session", err, {
      category: "focus",
      source: "Focus Timer",
    });
  }
}

export function selectFocusMode(mode: FocusMode, customMinutes?: number): void {
  stopTicker();
  state.running = false;
  state.mode = mode;
  state.elapsedSec = 0;
  state.sessionStartedAt = null;
  if (mode === "stopwatch") {
    state.targetSec = 0;
  } else {
    const mins = customMinutes ?? FOCUS_PRESETS[mode].minutes;
    state.targetSec = Math.max(60, Math.round(mins * 60));
  }
  emit();
}

export function setCustomFocusMinutes(minutes: number): void {
  const clamped = Math.max(1, Math.min(180, Math.round(minutes)));
  stopTicker();
  state.running = false;
  state.mode = "focus";
  state.targetSec = clamped * 60;
  state.elapsedSec = 0;
  state.sessionStartedAt = null;
  emit();
}

export function startFocusTimer(): void {
  if (state.running) return;
  if (!state.sessionStartedAt) {
    state.sessionStartedAt = Math.floor(Date.now() / 1000);
  }
  state.running = true;
  lastTickMs = Date.now();
  emit();

  stopTicker();
  tickHandle = window.setInterval(() => {
    const nowMs = Date.now();
    const delta = (nowMs - lastTickMs) / 1000;
    lastTickMs = nowMs;
    state.elapsedSec += delta;

    if (state.mode !== "stopwatch" && state.elapsedSec >= state.targetSec) {
      const finishedMode = state.mode;
      const finishedLabel =
        state.label.trim() || FOCUS_PRESETS[finishedMode].label;
      const mins = Math.round(state.targetSec / 60);
      state.elapsedSec = state.targetSec;
      state.running = false;
      stopTicker();
      playZenChime();
      sdk.notifications.success(`${finishedLabel} session complete`, {
        category: "focus",
        source: "Focus Timer",
        message: `${mins} min ${FOCUS_PRESETS[finishedMode].label.toLowerCase()} completed.`,
      });
      void finalizeCurrentSession(true).then(() => {
        state.elapsedSec = 0;
        state.sessionStartedAt = null;
        emit();
      });
      emit();
      return;
    }
    emit();
  }, 250);
}

export function pauseFocusTimer(): void {
  if (!state.running) return;
  state.running = false;
  stopTicker();
  emit();
}

export function toggleFocusTimer(): void {
  if (state.running) pauseFocusTimer();
  else startFocusTimer();
}

export function resetFocusTimer(): void {
  stopTicker();
  state.running = false;
  state.elapsedSec = 0;
  state.sessionStartedAt = null;
  emit();
}

export async function completeAndLogFocusTimer(): Promise<void> {
  stopTicker();
  state.running = false;
  await finalizeCurrentSession(true);
  state.elapsedSec = 0;
  state.sessionStartedAt = null;
  emit();
}

export async function removeFocusSession(id: string): Promise<void> {
  await deleteFocusSession(id);
  state.sessions = state.sessions.filter((s) => s.id !== id);
  emit();
}

export function getDisplaySeconds(s: FocusTimerState): number {
  if (s.mode === "stopwatch") return Math.floor(s.elapsedSec);
  return Math.max(0, Math.ceil(s.targetSec - s.elapsedSec));
}

export function formatTimerClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(rem)}`;
  return `${pad(mins)}:${pad(rem)}`;
}
