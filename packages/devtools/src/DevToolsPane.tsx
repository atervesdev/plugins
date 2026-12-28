import { useState } from "react";
import { Clock, Code2, Hash, KeyRound, Regex, Wrench } from "lucide-react";
import { getAtervesSdk, type Dictionary } from "@aterves/plugin-sdk";
import { EncodeJwtTool } from "./tools/EncodeJwtTool";
import { IdHashTool } from "./tools/IdHashTool";
import { JsonYamlTool } from "./tools/JsonYamlTool";
import { RegexTool } from "./tools/RegexTool";
import { TimestampTool } from "./tools/TimestampTool";

const { SegmentedButton } = getAtervesSdk().ui;

type ToolTab = "json-yaml" | "regex" | "encode-jwt" | "id-hash" | "timestamp";

export function DevToolsPane({ t: _t }: { t?: Dictionary }) {
  const [tool, setTool] = useState<ToolTab>("json-yaml");
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (k: string, val: string) => {
    void navigator.clipboard.writeText(val).then(() => {
      setCopied(k);
      window.setTimeout(() => setCopied(null), 1300);
    });
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <Wrench className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Dev &amp; Creator Utility Belt
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            PLG.29 // 工具 · OFFLINE
          </span>
        </div>

        <div className="flex items-center gap-1">
          <SegmentedButton active={tool === "json-yaml"} onClick={() => setTool("json-yaml")}>
            <Code2 className="w-3 h-3 mr-1 inline" />
            JSON / YAML
          </SegmentedButton>
          <SegmentedButton active={tool === "regex"} onClick={() => setTool("regex")}>
            <Regex className="w-3 h-3 mr-1 inline" />
            Regex
          </SegmentedButton>
          <SegmentedButton active={tool === "encode-jwt"} onClick={() => setTool("encode-jwt")}>
            <KeyRound className="w-3 h-3 mr-1 inline" />
            Base64 / URL / JWT
          </SegmentedButton>
          <SegmentedButton active={tool === "id-hash"} onClick={() => setTool("id-hash")}>
            <Hash className="w-3 h-3 mr-1 inline" />
            UUIDv7 / Hash
          </SegmentedButton>
          <SegmentedButton active={tool === "timestamp"} onClick={() => setTool("timestamp")}>
            <Clock className="w-3 h-3 mr-1 inline" />
            Timestamp
          </SegmentedButton>
        </div>
      </div>

      {/* Tool Body */}
      <div className="flex-1 overflow-y-auto p-5">
        {tool === "json-yaml" && <JsonYamlTool copied={copied} onCopy={copy} />}
        {tool === "regex" && <RegexTool />}
        {tool === "encode-jwt" && <EncodeJwtTool copied={copied} onCopy={copy} />}
        {tool === "id-hash" && <IdHashTool copied={copied} onCopy={copy} />}
        {tool === "timestamp" && <TimestampTool copied={copied} onCopy={copy} />}
      </div>
    </div>
  );
}
