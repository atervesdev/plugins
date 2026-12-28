import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";

const { Button, Input } = getAtervesSdk().ui;

interface TimestampToolProps {
  copied: string | null;
  onCopy: (key: string, val: string) => void;
}

export function TimestampTool({ copied, onCopy }: TimestampToolProps) {
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const parsedDate = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw) return null;
    if (/^-?\d+$/.test(raw)) {
      const n = Number(raw);
      const ms = Math.abs(n) > 1e12 ? n : n * 1000;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [tsInput]);

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-2">
        <Input
          value={tsInput}
          onChange={(e) => setTsInput(e.target.value)}
          mono
          placeholder="Unix seconds, milliseconds, or ISO date…"
          className="flex-1"
        />
        <Button variant="accent" size="sm" onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))}>
          Now (sec)
        </Button>
        <Button variant="outline" size="sm" onClick={() => setTsInput(String(Date.now()))}>
          Now (ms)
        </Button>
      </div>

      {parsedDate ? (
        <div className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
          {[
            { label: "UNIX (SEC)", val: String(Math.floor(parsedDate.getTime() / 1000)) },
            { label: "UNIX (MS)", val: String(parsedDate.getTime()) },
            { label: "ISO 8601 (UTC)", val: parsedDate.toISOString() },
            {
              label: "TOKYO (JST)",
              val: parsedDate.toLocaleString("en-GB", { timeZone: "Asia/Tokyo", hour12: false }),
            },
            {
              label: "JAKARTA (WIB)",
              val: parsedDate.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", hour12: false }),
            },
            { label: "LOCAL", val: parsedDate.toLocaleString() },
          ].map((r) => (
            <div key={r.label} className="px-4 py-2.5 flex items-center justify-between gap-3" style={{ borderColor: "var(--rule)" }}>
              <span className="w-32 shrink-0 text-[10px]" style={{ color: "var(--ink-muted)" }}>
                {r.label}
              </span>
              <span className="flex-1" style={{ color: "var(--ink-primary)" }}>
                {r.val}
              </span>
              <button
                type="button"
                onClick={() => onCopy(r.label, r.val)}
                className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                style={{ color: copied === r.label ? "var(--accent)" : "var(--ink-muted)" }}
              >
                {copied === r.label ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
          Unable to parse timestamp/date.
        </div>
      )}
    </div>
  );
}
