import { useMemo, useState } from "react";
import * as yaml from "js-yaml";
import { Check, Copy } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { JsonTreeNode } from "../JsonTreeNode";

const { Button, Textarea } = getAtervesSdk().ui;

interface JsonYamlToolProps {
  copied: string | null;
  onCopy: (key: string, val: string) => void;
}

export function JsonYamlTool({ copied, onCopy }: JsonYamlToolProps) {
  const [docInput, setDocInput] = useState(
    '{\n  "studio": "Aterves",\n  "version": 2,\n  "modules": ["PLG.21", "PLG.29"],\n  "theme": { "mode": "dark", "accent": "ember" }\n}'
  );
  const [docOutput, setDocOutput] = useState("");
  const [docErr, setDocErr] = useState<string | null>(null);

  const parsedTree = useMemo(() => {
    try {
      const parsed = yaml.load(docInput);
      return { ok: true as const, value: parsed };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [docInput]);

  const runDocTransform = (kind: "pretty-json" | "minify-json" | "to-yaml" | "to-json") => {
    setDocErr(null);
    try {
      const obj = yaml.load(docInput);
      if (kind === "pretty-json" || kind === "to-json") {
        setDocOutput(JSON.stringify(obj, null, 2));
      } else if (kind === "minify-json") {
        setDocOutput(JSON.stringify(obj));
      } else {
        setDocOutput(yaml.dump(obj, { indent: 2 }));
      }
    } catch (err) {
      setDocErr(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="accent" size="sm" onClick={() => runDocTransform("pretty-json")}>
          Format JSON
        </Button>
        <Button variant="outline" size="sm" onClick={() => runDocTransform("minify-json")}>
          Minify JSON
        </Button>
        <Button variant="outline" size="sm" onClick={() => runDocTransform("to-yaml")}>
          Convert → YAML
        </Button>
        <Button variant="outline" size="sm" onClick={() => runDocTransform("to-json")}>
          Convert → JSON
        </Button>
        {docOutput && (
          <Button variant="ghost" size="sm" onClick={() => onCopy("doc", docOutput)}>
            {copied === "doc" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
            <span>Copy Output</span>
          </Button>
        )}
        {docErr && (
          <span className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
            {docErr}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
            INPUT (JSON OR YAML)
          </div>
          <Textarea
            rows={16}
            value={docInput}
            onChange={(e) => setDocInput(e.target.value)}
            className="font-mono-tech text-[11.5px]"
          />
        </div>
        <div className="space-y-1.5">
          <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
            OUTPUT
          </div>
          <Textarea
            rows={16}
            readOnly
            value={docOutput}
            placeholder="Click a format/convert button above…"
            className="font-mono-tech text-[11.5px]"
          />
        </div>
        <div className="space-y-1.5">
          <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
            TREE EXPLORER (CLICK KEY TO COPY PATH)
          </div>
          <div
            className="h-[346px] overflow-auto border rounded-[2px] p-2"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            {parsedTree.ok ? (
              <JsonTreeNode
                name="root"
                value={parsedTree.value}
                path=""
                onCopyPath={(p) => onCopy("path", p)}
              />
            ) : (
              <div className="p-3 font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
                {parsedTree.error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
