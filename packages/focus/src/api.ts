import { generateId, getAtervesSdk } from "@aterves/plugin-sdk";

const PLUGIN_ID = "aterves.focus";
const sdk = getAtervesSdk();
const db = sdk.createPluginDb(PLUGIN_ID);

export type FocusMode = "focus" | "deep" | "short" | "long" | "stopwatch";

export interface FocusSession {
  id: string;
  workspaceId: string;
  mode: FocusMode | string;
  label: string;
  durationSec: number;
  completedSec: number;
  completed: boolean;
  startedAt: number;
  endedAt: number;
}

export interface RecordFocusSessionInput {
  workspaceId?: string;
  mode: string;
  label: string;
  durationSec: number;
  completedSec: number;
  completed: boolean;
  startedAt?: number;
  endedAt?: number;
}

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!sdk.runtime.isTauri()) return Promise.resolve();
  if (!schemaReady) {
    schemaReady = db
      .transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS focus_sessions (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            mode TEXT NOT NULL DEFAULT 'focus',
            label TEXT NOT NULL DEFAULT '',
            duration_sec INTEGER NOT NULL DEFAULT 1500,
            completed_sec INTEGER NOT NULL DEFAULT 0,
            completed INTEGER NOT NULL DEFAULT 1,
            started_at INTEGER NOT NULL,
            ended_at INTEGER NOT NULL
          )`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_focus_sessions_ended ON focus_sessions(ended_at DESC)`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_focus_sessions_ws ON focus_sessions(workspace_id)`,
        },
      ])
      .then(() => undefined);
  }
  return schemaReady;
}

function rowToSession(row: Record<string, unknown>): FocusSession {
  return {
    id: String(row.id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    mode: String(row.mode ?? "focus"),
    label: String(row.label ?? ""),
    durationSec: Number(row.duration_sec ?? 1500),
    completedSec: Number(row.completed_sec ?? 0),
    completed: Number(row.completed ?? 1) !== 0,
    startedAt: Number(row.started_at ?? 0),
    endedAt: Number(row.ended_at ?? 0),
  };
}

export async function listFocusSessions(
  workspaceId?: string,
  limit = 200
): Promise<FocusSession[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const cap = Math.max(1, Math.min(1000, limit));
  const ws = (workspaceId ?? "").trim();
  const rows = ws
    ? await db.query(
        `SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at
         FROM focus_sessions WHERE workspace_id = ?1 ORDER BY ended_at DESC LIMIT ?2`,
        [ws, cap]
      )
    : await db.query(
        `SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at
         FROM focus_sessions ORDER BY ended_at DESC LIMIT ?1`,
        [cap]
      );
  return rows.map(rowToSession);
}

export async function recordFocusSession(
  input: RecordFocusSessionInput
): Promise<FocusSession> {
  const now = Math.floor(Date.now() / 1000);
  const completedSec = Math.max(0, Math.round(input.completedSec));
  const endedAt = input.endedAt ?? now;
  const startedAt = input.startedAt ?? Math.max(0, endedAt - completedSec);
  const session: FocusSession = {
    id: generateId("focus"),
    workspaceId: (input.workspaceId ?? "").trim(),
    mode: input.mode.trim() || "focus",
    label: input.label.trim(),
    durationSec: Math.max(0, Math.round(input.durationSec)),
    completedSec,
    completed: Boolean(input.completed),
    startedAt,
    endedAt,
  };
  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    await db.execute(
      `INSERT INTO focus_sessions (id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      [
        session.id,
        session.workspaceId,
        session.mode,
        session.label,
        session.durationSec,
        session.completedSec,
        session.completed ? 1 : 0,
        session.startedAt,
        session.endedAt,
      ]
    );
  }
  return session;
}

export async function deleteFocusSession(id: string): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  await db.execute(`DELETE FROM focus_sessions WHERE id = ?1`, [id]);
}
