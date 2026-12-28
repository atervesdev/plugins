import { useCallback, useEffect, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { digestHex, generateUuidV7 } from "../helpers";

const { Button, Input } = getAtervesSdk().ui;

interface IdHashToolProps {
  copied: string | null;
  onCopy: (key: string, val: string) => void;
}

export function IdHashTool({ copied, onCopy }: IdHashToolProps) {
  const [uuids, setUuids] = useState<string[]>(() =>
    Array.from({ length: 5 }, () => generateUuidV7())
  );
  const [hashInput, setHashInput] = useState("aterves-studio");
  const [hashes, setHashes] = useState<{ sha1: string; sha256: string; sha512: string } | null>(null);

  const computeHashes = useCallback(async (val: string) => {
    const [sha1, sha256, sha512] = await Promise.all([
      digestHex("SHA-1", val),
      digestHex("SHA-256", val),
      digestHex("SHA-512", val),
    ]);
    setHashes({ sha1, sha256, sha512 });
  }, []);

  useEffect(() => {
    void computeHashes(hashInput);
    // Run once on mount to populate initial hashes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
            UUIDv7 GENERATOR (TIME-SORTABLE)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="accent"
              size="sm"
              onClick={() => setUuids(Array.from({ length: 5 }, () => generateUuidV7()))}
            >
              <RefreshCw className="w-3 h-3 mr-1" />
              <span>Regenerate 5</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onCopy("uuids", uuids.join("\n"))}>
              Copy All
            </Button>
          </div>
        </div>
        <div className="border rounded-[2px] divide-y" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
          {uuids.map((id) => (
            <div
              key={id}
              className="px-3.5 py-2 flex items-center justify-between font-mono-tech text-[11.5px]"
              style={{ borderColor: "var(--rule)" }}
            >
              <span style={{ color: "var(--ink-primary)" }}>{id}</span>
              <button
                type="button"
                onClick={() => onCopy(id, id)}
                className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                style={{ color: copied === id ? "var(--accent)" : "var(--ink-muted)" }}
              >
                {copied === id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t space-y-3" style={{ borderColor: "var(--rule)" }}>
        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
          CRYPTOGRAPHIC HASH (WEB CRYPTO)
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={hashInput}
            onChange={(e) => {
              setHashInput(e.target.value);
              void computeHashes(e.target.value);
            }}
            mono
            className="flex-1"
          />
          <Button variant="outline" size="sm" onClick={() => void computeHashes(hashInput)}>
            Hash
          </Button>
        </div>
        {hashes && (
          <div className="border rounded-[2px] divide-y font-mono-tech text-[11px]" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
            {[
              { label: "SHA-1", val: hashes.sha1 },
              { label: "SHA-256", val: hashes.sha256 },
              { label: "SHA-512", val: hashes.sha512 },
            ].map((h) => (
              <div key={h.label} className="px-3.5 py-2.5 flex items-center justify-between gap-3" style={{ borderColor: "var(--rule)" }}>
                <span className="w-16 shrink-0" style={{ color: "var(--accent)" }}>
                  {h.label}
                </span>
                <span className="truncate flex-1" style={{ color: "var(--ink-primary)" }}>
                  {h.val}
                </span>
                <button
                  type="button"
                  onClick={() => onCopy(h.label, h.val)}
                  className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                  style={{ color: copied === h.label ? "var(--accent)" : "var(--ink-muted)" }}
                >
                  {copied === h.label ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
