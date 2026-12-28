import { useMemo, useState } from "react";
import { getAtervesSdk } from "@aterves/plugin-sdk";

const { Input, Textarea } = getAtervesSdk().ui;

export function RegexTool() {
  const [rxPattern, setRxPattern] = useState("([A-Z]{3})\\.(\\d{2})");
  const [rxFlags, setRxFlags] = useState("g");
  const [rxSample, setRxSample] = useState("Modules: PLG.01 Explorer, PLG.21 PDF Reader, PLG.29 DevTools");
  const [rxReplace, setRxReplace] = useState("[$1-$2]");

  const regexEval = useMemo(() => {
    try {
      const re = new RegExp(rxPattern, rxFlags);
      const matches: { full: string; index: number; groups: string[] }[] = [];
      if (rxFlags.includes("g")) {
        let m: RegExpExecArray | null;
        let guard = 0;
        while ((m = re.exec(rxSample)) !== null && guard++ < 200) {
          matches.push({ full: m[0], index: m.index, groups: m.slice(1) });
          if (m[0].length === 0) re.lastIndex++;
        }
      } else {
        const m = re.exec(rxSample);
        if (m) matches.push({ full: m[0], index: m.index, groups: m.slice(1) });
      }
      const replaced = rxSample.replace(new RegExp(rxPattern, rxFlags), rxReplace);
      return { ok: true as const, matches, replaced };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [rxPattern, rxFlags, rxSample, rxReplace]);

  return (
    <div className="max-w-4xl space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-3">
          <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            PATTERN
          </div>
          <Input value={rxPattern} onChange={(e) => setRxPattern(e.target.value)} mono />
        </div>
        <div>
          <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            FLAGS
          </div>
          <Input value={rxFlags} onChange={(e) => setRxFlags(e.target.value)} mono placeholder="gim" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            TEST STRING
          </div>
          <Textarea
            rows={6}
            value={rxSample}
            onChange={(e) => setRxSample(e.target.value)}
            className="font-mono-tech text-[11.5px]"
          />
        </div>
        <div>
          <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            REPLACE TEMPLATE → PREVIEW
          </div>
          <Input
            value={rxReplace}
            onChange={(e) => setRxReplace(e.target.value)}
            mono
            className="mb-2"
          />
          <div
            className="p-3 border rounded-[2px] font-mono-tech text-[11.5px] min-h-[92px] whitespace-pre-wrap"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)", color: "var(--ink-primary)" }}
          >
            {regexEval.ok ? regexEval.replaced : regexEval.error}
          </div>
        </div>
      </div>

      <div
        className="border rounded-[2px] p-4 space-y-2"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
          MATCHES ({regexEval.ok ? regexEval.matches.length : 0})
        </div>
        {regexEval.ok ? (
          <div className="space-y-1.5">
            {regexEval.matches.map((m, idx) => (
              <div
                key={idx}
                className="px-3 py-1.5 rounded-[2px] border flex flex-wrap items-center gap-3 font-mono-tech text-[11px]"
                style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}
              >
                <span style={{ color: "var(--accent)" }}>#{idx + 1}</span>
                <span style={{ color: "var(--ink-primary)" }}>{JSON.stringify(m.full)}</span>
                <span style={{ color: "var(--ink-faint)" }}>@{m.index}</span>
                {m.groups.length > 0 && (
                  <span style={{ color: "var(--ink-secondary)" }}>
                    groups: [{m.groups.map((g) => JSON.stringify(g)).join(", ")}]
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
            {regexEval.error}
          </div>
        )}
      </div>
    </div>
  );
}
