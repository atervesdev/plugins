import { generateId, getAtervesSdk } from "@aterves/plugin-sdk";

const PLUGIN_ID = "aterves.tasks";
const sdk = getAtervesSdk();
const db = sdk.createPluginDb(PLUGIN_ID);
const wsFs = sdk.createPluginFs(PLUGIN_ID);

export type TaskStatus = "todo" | "doing" | "done";
export type TaskPriority = "low" | "med" | "high";

export interface TaskItem {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  tags: string[];
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface TodoSyncResult {
  filePath: string;
  count: number;
}

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!sdk.runtime.isTauri()) return Promise.resolve();
  if (!schemaReady) {
    schemaReady = db
      .transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'todo',
            priority TEXT NOT NULL DEFAULT 'med',
            due_date TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            position INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON tasks(workspace_id, status, position)`,
        },
      ])
      .then(() => undefined);
  }
  return schemaReady;
}

function normalizeStatus(raw?: string): TaskStatus {
  const s = (raw ?? "todo").trim().toLowerCase();
  if (s === "doing" || s === "in_progress") return "doing";
  if (s === "done" || s === "completed") return "done";
  return "todo";
}

function normalizePriority(raw?: string): TaskPriority {
  const p = (raw ?? "med").trim().toLowerCase();
  if (p === "high" || p === "low") return p;
  return "med";
}

function parseTags(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function rowToTask(row: Record<string, unknown>): TaskItem {
  return {
    id: String(row.id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    status: normalizeStatus(String(row.status ?? "todo")),
    priority: normalizePriority(String(row.priority ?? "med")),
    dueDate: String(row.due_date ?? ""),
    tags: parseTags(row.tags_json),
    position: Number(row.position ?? 0),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export async function listTasks(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<TaskItem[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const ws = (workspaceId ?? "").trim();
  const rows =
    scope === "workspace" && ws
      ? await db.query(
          `SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
           FROM tasks WHERE workspace_id = ?1 ORDER BY position ASC, updated_at DESC`,
          [ws]
        )
      : await db.query(
          `SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
           FROM tasks ORDER BY position ASC, updated_at DESC`
        );
  return rows.map(rowToTask);
}

export async function createTask(input: {
  workspaceId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  tags?: string[];
}): Promise<TaskItem> {
  await ensureSchema();
  const title = input.title.trim();
  if (!title) throw new Error("Task title cannot be empty");
  const now = Math.floor(Date.now() / 1000);
  const status = normalizeStatus(input.status);
  const priority = normalizePriority(input.priority);
  const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);

  const posRows = await db.query<{ max_pos: number | null }>(
    `SELECT MAX(position) AS max_pos FROM tasks WHERE workspace_id = ?1 AND status = ?2`,
    [input.workspaceId, status]
  );
  const position = Number(posRows[0]?.max_pos ?? -1) + 1;

  const task: TaskItem = {
    id: generateId("task"),
    workspaceId: input.workspaceId,
    title,
    description: (input.description ?? "").trim(),
    status,
    priority,
    dueDate: (input.dueDate ?? "").trim(),
    tags,
    position,
    createdAt: now,
    updatedAt: now,
  };

  await db.execute(
    `INSERT INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
    [
      task.id,
      task.workspaceId,
      task.title,
      task.description,
      task.status,
      task.priority,
      task.dueDate,
      JSON.stringify(task.tags),
      task.position,
      task.createdAt,
      task.updatedAt,
    ]
  );
  sdk.events.emit("tasks:changed", { workspaceId: task.workspaceId });
  return task;
}

export async function updateTask(input: {
  id: string;
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  tags?: string[];
  position?: number;
}): Promise<TaskItem> {
  await ensureSchema();
  const rows = await db.query(
    `SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
     FROM tasks WHERE id = ?1`,
    [input.id]
  );
  if (rows.length === 0) throw new Error("Task not found");
  const cur = rowToTask(rows[0]);
  const next: TaskItem = {
    ...cur,
    title: input.title !== undefined ? input.title.trim() || cur.title : cur.title,
    description: input.description !== undefined ? input.description : cur.description,
    status: input.status !== undefined ? normalizeStatus(input.status) : cur.status,
    priority: input.priority !== undefined ? normalizePriority(input.priority) : cur.priority,
    dueDate: input.dueDate !== undefined ? input.dueDate.trim() : cur.dueDate,
    tags: input.tags !== undefined ? input.tags.map((t) => t.trim()).filter(Boolean) : cur.tags,
    position: input.position !== undefined ? input.position : cur.position,
    updatedAt: Math.floor(Date.now() / 1000),
  };

  await db.execute(
    `UPDATE tasks
     SET title = ?1, description = ?2, status = ?3, priority = ?4, due_date = ?5, tags_json = ?6, position = ?7, updated_at = ?8
     WHERE id = ?9`,
    [
      next.title,
      next.description,
      next.status,
      next.priority,
      next.dueDate,
      JSON.stringify(next.tags),
      next.position,
      next.updatedAt,
      next.id,
    ]
  );
  sdk.events.emit("tasks:changed", { workspaceId: next.workspaceId });
  return next;
}

export async function deleteTask(id: string): Promise<void> {
  await ensureSchema();
  await db.execute(`DELETE FROM tasks WHERE id = ?1`, [id]);
  sdk.events.emit("tasks:changed", {});
}

export async function exportTasksToTodoMd(workspaceId: string): Promise<TodoSyncResult> {
  const tasks = await listTasks(workspaceId, "workspace");
  const sections: Array<[TaskStatus, string]> = [
    ["todo", "To Do"],
    ["doing", "In Progress"],
    ["done", "Done"],
  ];
  const lines: string[] = ["# TODO", ""];
  for (const [status, heading] of sections) {
    const items = tasks.filter((t) => t.status === status);
    lines.push(`## ${heading}`, "");
    if (items.length === 0) {
      lines.push("_None_", "");
      continue;
    }
    for (const item of items) {
      const box = status === "done" ? "[x]" : "[ ]";
      const meta: string[] = [];
      if (item.priority !== "med") meta.push(`!${item.priority}`);
      if (item.dueDate) meta.push(`@${item.dueDate}`);
      for (const tg of item.tags) meta.push(`#${tg}`);
      lines.push(`- ${box} ${item.title}${meta.length ? ` ${meta.join(" ")}` : ""}`);
      if (item.description.trim()) {
        for (const dl of item.description.trim().split(/\r?\n/)) {
          lines.push(`  > ${dl}`);
        }
      }
    }
    lines.push("");
  }
  await wsFs.writeText(workspaceId, "TODO.md", lines.join("\n"));
  return { filePath: "TODO.md", count: tasks.length };
}

export async function importTasksFromTodoMd(workspaceId: string): Promise<TodoSyncResult> {
  const content = await wsFs.readText(workspaceId, "TODO.md");
  const existing = await listTasks(workspaceId, "workspace");
  const existingTitles = new Set(existing.map((t) => t.title.toLowerCase()));

  let sectionStatus: TaskStatus = "todo";
  let imported = 0;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^##\s+in\s+progress/i.test(line) || /^##\s+doing/i.test(line)) {
      sectionStatus = "doing";
      continue;
    }
    if (/^##\s+done/i.test(line) || /^##\s+completed/i.test(line)) {
      sectionStatus = "done";
      continue;
    }
    if (/^##\s+/.test(line)) {
      sectionStatus = "todo";
      continue;
    }
    const m = line.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (!m) continue;
    const checked = m[1].toLowerCase() === "x";
    let body = m[2].trim();

    let priority: TaskPriority = "med";
    let dueDate = "";
    const tags: string[] = [];

    body = body
      .replace(/\s+!(high|med|low)\b/gi, (_, p) => {
        priority = normalizePriority(p);
        return "";
      })
      .replace(/\s+@(\d{4}-\d{2}-\d{2})\b/g, (_, d) => {
        dueDate = d;
        return "";
      })
      .replace(/\s+#([A-Za-z0-9_-]+)/g, (_, tag) => {
        tags.push(tag);
        return "";
      })
      .trim();

    if (!body || existingTitles.has(body.toLowerCase())) continue;
    existingTitles.add(body.toLowerCase());
    await createTask({
      workspaceId,
      title: body,
      status: checked ? "done" : sectionStatus,
      priority,
      dueDate,
      tags,
    });
    imported += 1;
  }

  return { filePath: "TODO.md", count: imported };
}
