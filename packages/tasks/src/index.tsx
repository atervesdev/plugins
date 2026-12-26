import { useEffect, useState } from "react";
import { CheckSquare } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { createTask, listTasks, type TaskItem } from "./api";
import { TasksPane } from "./TasksPane";

const PLUGIN_ID = "aterves.tasks";
const sdk = getAtervesSdk();

function HomeTasksWidget({
  activeWorkspaceId,
  openPluginTab,
}: {
  activeWorkspaceId: string;
  openPluginTab: (pluginId: string, state?: unknown) => void;
}) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      if (!activeWorkspaceId) {
        setTasks([]);
        return;
      }
      void listTasks(activeWorkspaceId, "workspace")
        .then((list) => {
          if (active) setTasks(list.filter((tk) => tk.status !== "done").slice(0, 4));
        })
        .catch(() => {
          if (active) setTasks([]);
        });
    };
    load();
    const unsub = sdk.events.on("tasks:changed", load);
    return () => {
      active = false;
      unsub();
    };
  }, [activeWorkspaceId]);

  return (
    <button
      type="button"
      onClick={() => openPluginTab(PLUGIN_ID)}
      className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
    >
      <div className="flex items-center gap-3 min-w-0">
        <CheckSquare
          className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
          style={{ color: "var(--accent)" }}
        />
        <div className="min-w-0">
          <div className="aterves-title text-[12px] truncate" style={{ color: "var(--ink-primary)" }}>
            Today / Up Next
          </div>
          <div className="font-mono-tech text-[9.5px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
            {tasks.length > 0
              ? tasks.map((tk) => tk.title).slice(0, 2).join(" Â· ")
              : "KANBAN Â· TODO.MD SYNC"}
          </div>
        </div>
      </div>
      <span
        className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px]"
        style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
      >
        {tasks.length}
      </span>
    </button>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.24",
  apiVersion: 1,
  name: "Tasks / Kanban",
  jpName: "èª²é¡Œ",
  category: "studio",
  order: 21,
  enabled: true,
  tab: {
    title: "Tasks",
    jpTitle: "èª²é¡Œ",
    titleKey: "tasksTitle",
    icon: "check-square",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Tasks",
    jpLabel: "èª²é¡Œ",
    labelKey: "tasksTitle",
    icon: "check-square",
    order: 10,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <TasksPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onRefreshWorkspace={ctx.refreshWorkspace}
      />
    ) : null,
  paletteCommands: (ctx) => [
    {
      id: "open-tasks",
      section: "navigation",
      label: "Tasks / Kanban",
      subLabel: ctx.bilingual ? "èª²é¡Œ" : undefined,
      keywords: ["tasks", "kanban", "todo", "board", "checklist", "èª²é¡Œ"],
      icon: "check-square",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  homeWidgets: [
    {
      id: "tasks-today",
      title: "Today / Up Next",
      order: 40,
      render: ({ activeWorkspaceId, openPluginTab }) => (
        <HomeTasksWidget
          activeWorkspaceId={activeWorkspaceId}
          openPluginTab={openPluginTab}
        />
      ),
    },
  ],
  aiTools: [
    {
      name: "list_tasks",
      description:
        "List tasks on the active workspace's Kanban board (optionally filtered by status).",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["todo", "doing", "done"],
            description: "Optional status filter.",
          },
        },
      },
      execute: async (args, { activeWorkspaceId }) => {
        const statusFilter =
          typeof args.status === "string" ? args.status.trim().toLowerCase() : "";
        const all = await listTasks(activeWorkspaceId, "workspace");
        const filtered = statusFilter ? all.filter((t) => t.status === statusFilter) : all;
        return {
          ok: true,
          summary: `${filtered.length} task${filtered.length === 1 ? "" : "s"}`,
          data: {
            count: filtered.length,
            tasks: filtered.slice(0, 30).map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              priority: t.priority,
              dueDate: t.dueDate || undefined,
              tags: t.tags,
            })),
          },
        };
      },
    },
    {
      name: "create_task",
      description: "Create a new task card in the active workspace's Tasks/Kanban board.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Task title." },
          description: { type: "string", description: "Optional notes/details." },
          status: { type: "string", enum: ["todo", "doing", "done"] },
          priority: { type: "string", enum: ["low", "med", "high"] },
          due_date: { type: "string", description: "Optional YYYY-MM-DD due date." },
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["title"],
      },
      execute: async (args, { activeWorkspaceId }) => {
        const title = typeof args.title === "string" ? args.title.trim() : "";
        if (!title) return { ok: false, summary: "Missing title", data: { error: "title is required" } };
        const tags = Array.isArray(args.tags)
          ? args.tags.filter((x): x is string => typeof x === "string")
          : undefined;
        const created = await createTask({
          workspaceId: activeWorkspaceId,
          title,
          description: typeof args.description === "string" ? args.description : undefined,
          status: (typeof args.status === "string" ? args.status : "todo") as "todo" | "doing" | "done",
          priority: (typeof args.priority === "string" ? args.priority : "med") as "low" | "med" | "high",
          dueDate: typeof args.due_date === "string" ? args.due_date : undefined,
          tags,
        });
        return {
          ok: true,
          summary: `Created task "${created.title}"`,
          data: { created: true, id: created.id, title: created.title, status: created.status },
        };
      },
    },
  ],
  searchProvider: async (query, { activeWorkspaceId, scopeAll }) => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const list = await listTasks(activeWorkspaceId, scopeAll ? "all" : "workspace");
    const tokens = q.split(/\s+/).filter(Boolean);
    return list
      .map((t) => {
        const hay = `${t.title} ${t.description} ${t.tags.join(" ")} ${t.status}`.toLowerCase();
        if (!tokens.every((tok) => hay.includes(tok))) return null;
        const score = t.title.toLowerCase().includes(q) ? 110 : 60;
        return {
          id: t.id,
          pluginId: PLUGIN_ID,
          kindLabel: "Tasks",
          title: t.title,
          subtitle: `${t.status.toUpperCase()} Â· ${t.priority.toUpperCase()}${t.dueDate ? ` Â· due ${t.dueDate}` : ""}`,
          snippet: t.description.slice(0, 120),
          score,
          tags: t.tags,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  },
  docs: {
    summary:
      "Per-workspace Kanban board and task list with optional TODO.md sync, Home Today widget, and AI tools.",
    capabilities: [
      "3-column Kanban board (To Do / In Progress / Done) and compact list view",
      "Priorities, due dates, tags, and workspace vs global scope",
      "Bidirectional TODO.md export and import in the workspace root",
    ],
    aiContext:
      "Tasks/Kanban manages workspace tasks with priorities, due dates, and TODO.md sync.",
  },
  quickActions: [
    {
      id: "open-tasks",
      moduleId: PLUGIN_ID,
      label: "Tasks / Kanban",
      description: "Open workspace task board & TODO.md sync",
      icon: "tasks",
      order: 65,
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-tasks") {
      ctx.openPluginTab(PLUGIN_ID);
    }
  },
});
