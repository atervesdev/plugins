import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import { decodeJwt } from "../helpers";

const { Button, Textarea } = getAtervesSdk().ui;

interface EncodeJwtToolProps {
  copied: string | null;
  onCopy: (key: string, val: string) => void;
}

export function EncodeJwtTool({ copied, onCopy }: EncodeJwtToolProps) {
  const [encInput, setEncInput] = useState("Aterves — 東京工芸スタジオ");
  const [encOutput, setEncOutput] = useState("");
  const [jwtInput, setJwtInput] = useState("");
  const decodedJwt = useMemo(() => (jwtInput.trim() ? decodeJwt(jwtInput) : null), [jwtInput]);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-3">
        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
          BASE64 &amp; URL ENCODER / DECODER
        </div>
        <Textarea
          rows={4}
          value={encInput}
          onChange={(e) => setEncInput(e.target.value)}
          className="font-mono-tech text-[11.5px]"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="accent"
            size="sm"
            onClick={() => {
              try {
                setEncOutput(btoa(unescape(encodeURIComponent(encInput))));
              } catch (e) {
                setEncOutput(String(e));
              }
            }}
          >
            Base64 Encode
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              try {
                setEncOutput(decodeURIComponent(escape(atob(encInput.trim()))));
              } catch (e) {
                setEncOutput(`Decode error: ${String(e)}`);
              }
            }}
          >
            Base64 Decode
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEncOutput(encodeURIComponent(encInput))}>
            URL Encode
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              try {
                setEncOutput(decodeURIComponent(encInput));
              } catch (e) {
                setEncOutput(`Decode error: ${String(e)}`);
              }
            }}
          >
            URL Decode
          </Button>
          {encOutput && (
            <Button variant="ghost" size="sm" onClick={() => onCopy("enc", encOutput)}>
              {copied === "enc" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
              <span>Copy</span>
            </Button>
          )}
        </div>
        <Textarea rows={4} readOnly value={encOutput} className="font-mono-tech text-[11.5px]" />
      </div>

      <div className="pt-4 border-t space-y-3" style={{ borderColor: "var(--rule)" }}>
        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
          JWT INSPECTOR
        </div>
        <Textarea
          rows={3}
          value={jwtInput}
          onChange={(e) => setJwtInput(e.target.value)}
          placeholder="Paste a JWT token (eyJhbGci...) to inspect header & claims offline…"
          className="font-mono-tech text-[11.5px]"
        />
        {decodedJwt && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="border rounded-[2px] p-3" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
              <div className="font-mono-tech text-[9.5px] uppercase mb-1" style={{ color: "var(--accent)" }}>
                HEADER
              </div>
              <pre className="font-mono-tech text-[11px] overflow-auto">
                {JSON.stringify(decodedJwt.header, null, 2)}
              </pre>
            </div>
            <div className="border rounded-[2px] p-3" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
              <div className="font-mono-tech text-[9.5px] uppercase mb-1" style={{ color: "var(--accent)" }}>
                PAYLOAD
              </div>
              <pre className="font-mono-tech text-[11px] overflow-auto">
                {JSON.stringify(decodedJwt.payload, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
