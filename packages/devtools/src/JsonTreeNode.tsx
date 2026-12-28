import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export function JsonTreeNode({
  name,
  value,
  path,
  onCopyPath,
}: {
  name: string;
  value: unknown;
  path: string;
  onCopyPath: (p: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const isObj = value !== null && typeof value === "object";
  if (!isObj) {
    return (
      <div className="flex items-center gap-2 py-0.5 pl-4 font-mono-tech text-[11px] hover:bg-[var(--bg-hover)]">
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          className="cursor-pointer hover:underline"
          style={{ color: "var(--ink-secondary)" }}
          title={`Copy path: ${path}`}
        >
          {name}:
        </button>
        <span style={{ color: typeof value === "string" ? "#22a06b" : "var(--accent)" }}>
          {JSON.stringify(value)}
        </span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="pl-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 py-0.5 font-mono-tech text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{ color: "var(--ink-primary)" }}
      >
        <span style={{ color: "var(--ink-faint)" }}>{open ? "▾" : "▸"}</span>
        <span>{name}</span>
        <span style={{ color: "var(--ink-faint)" }}>
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>
      {open &&
        entries.map(([k, v]) => (
          <JsonTreeNode
            key={k}
            name={k}
            value={v}
            path={Array.isArray(value) ? `${path}[${k}]` : path ? `${path}.${k}` : k}
            onCopyPath={onCopyPath}
          />
        ))}
    </div>
  );
}
