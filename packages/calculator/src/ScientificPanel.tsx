import type { ReactNode, RefObject } from "react";
import { Check, Copy, Delete, FilePlus2, Search, Trash2, X } from "lucide-react";
import type { Dictionary } from "@aterves/plugin-sdk";
import { evaluateExpression, formatNumber } from "./engine";
import {
  clearCalculatorHistory,
  getCalculatorState,
  removeHistoryItem,
  setCalculatorExpression,
  setCalculatorMemory,
} from "./store";

type CalculatorState = ReturnType<typeof getCalculatorState>;

interface ScientificPanelProps {
  t: Dictionary;
  calc: CalculatorState;
  sciLive: ReturnType<typeof evaluateExpression> | null;
  sciError: string | null;
  setSciError: (v: string | null) => void;
  invMode: boolean;
  setInvMode: (fn: (v: boolean) => boolean) => void;
  hypMode: boolean;
  setHypMode: (fn: (v: boolean) => boolean) => void;
  trigPrefix: string;
  trigSuffix: string;
  sciInputRef: RefObject<HTMLInputElement | null>;
  historyQuery: string;
  setHistoryQuery: (v: string) => void;
  filteredHistory: CalculatorState["history"];
  copiedId: string | null;
  copyValue: (id: string, text: string) => void;
  insertSciToken: (token: string) => void;
  handleSciBackspace: () => void;
  handleSciNegate: () => void;
  evaluateScientific: () => void;
  sendExpressionToSheet: (expr: string) => void;
}

export function ScientificPanel({
  t,
  calc,
  sciLive,
  sciError,
  setSciError,
  invMode,
  setInvMode,
  hypMode,
  setHypMode,
  trigPrefix,
  trigSuffix,
  sciInputRef,
  historyQuery,
  setHistoryQuery,
  filteredHistory,
  copiedId,
  copyValue,
  insertSciToken,
  handleSciBackspace,
  handleSciNegate,
  evaluateScientific,
  sendExpressionToSheet,
}: ScientificPanelProps) {
  return (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Main Stage: Top Display + Bottom Split Key Deck */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Full-Width Display Stage */}
            <div
              className="px-6 pt-4 pb-5 border-b shrink-0 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center justify-between gap-3 font-mono-tech text-[10px] select-none">
                <div className="flex items-center gap-3">
                  <span
                    className="tracking-[0.14em] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    SCIENTIFIC // {calc.angleMode.toUpperCase()}
                  </span>
                  <span
                    className="px-1.5 py-[1px] rounded-[2px] border"
                    style={{
                      borderColor:
                        calc.memory !== 0 ? "var(--accent)" : "var(--rule)",
                      color:
                        calc.memory !== 0
                          ? "var(--accent)"
                          : "var(--ink-faint)",
                    }}
                  >
                    M = {formatNumber(calc.memory, { grouping: true })}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {calc.expression.trim() && (
                    <button
                      type="button"
                      onClick={() => sendExpressionToSheet(calc.expression)}
                      className="h-6 px-2 rounded-[2px] border flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                      title="Send expression to Scratchpad sheet"
                    >
                      <FilePlus2 className="w-3 h-3 stroke-[1.35]" />
                      <span>TO SHEET</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const val = sciLive?.ok
                        ? formatNumber(sciLive.value, { grouping: false })
                        : calc.expression;
                      if (val) copyValue("sci-res", val);
                    }}
                    className="h-6 px-2 rounded-[2px] border flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        copiedId === "sci-res"
                          ? "var(--accent)"
                          : "var(--rule)",
                      color:
                        copiedId === "sci-res"
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                  >
                    {copiedId === "sci-res" ? (
                      <Check className="w-3 h-3 stroke-[1.6]" />
                    ) : (
                      <Copy className="w-3 h-3 stroke-[1.35]" />
                    )}
                    <span>{copiedId === "sci-res" ? t.copied : "COPY"}</span>
                  </button>
                </div>
              </div>

              <input
                ref={sciInputRef}
                type="text"
                value={calc.expression}
                onChange={(e) => {
                  setSciError(null);
                  setCalculatorExpression(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    evaluateScientific();
                  }
                }}
                placeholder="Type an expression, e.g. sin(45)^2 + log(1000) + 5!"
                className="w-full bg-transparent text-right font-mono-tech text-[28px] font-light tracking-[-0.02em] outline-none placeholder:text-[var(--ink-faint)] placeholder:text-[15px]"
                style={{ color: "var(--ink-primary)" }}
              />

              <div className="flex items-center justify-between gap-4 min-h-[24px]">
                <span
                  className="font-mono-tech text-[10px] truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {calc.history[0]
                    ? `ANS = ${calc.history[0].result}`
                    : "ENTER TO EVALUATE · ANS RECALLS LAST"}
                </span>
                <span
                  className="font-mono-tech text-[17px] font-light truncate text-right"
                  style={{
                    color: sciError
                      ? "var(--accent)"
                      : sciLive?.ok
                      ? "var(--accent)"
                      : "var(--ink-faint)",
                  }}
                >
                  {sciError
                    ? sciError
                    : sciLive?.ok
                    ? `= ${sciLive.formatted}`
                    : "0"}
                </span>
              </div>
            </div>

            {/* Bottom Split Key Deck: Left Functions | Right Classic Numpad */}
            <div className="flex-1 flex min-h-0 overflow-hidden select-none">
              {/* Left Deck: Scientific & Memory Functions */}
              <div
                className="flex-[1.05] min-w-[260px] border-r p-4 flex flex-col gap-2.5 overflow-y-auto"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em] uppercase">
                  <span style={{ color: "var(--ink-faint)" }}>
                    FUNCTIONS &amp; MEMORY
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setInvMode((v) => !v)}
                      className="h-5 px-2 rounded-[2px] border cursor-pointer transition-colors"
                      style={{
                        borderColor: invMode ? "var(--accent)" : "var(--rule)",
                        backgroundColor: invMode
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                        color: invMode ? "var(--accent)" : "var(--ink-muted)",
                      }}
                    >
                      2ND / INV
                    </button>
                    <button
                      type="button"
                      onClick={() => setHypMode((v) => !v)}
                      className="h-5 px-2 rounded-[2px] border cursor-pointer transition-colors"
                      style={{
                        borderColor: hypMode ? "var(--accent)" : "var(--rule)",
                        backgroundColor: hypMode
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                        color: hypMode ? "var(--accent)" : "var(--ink-muted)",
                      }}
                    >
                      HYP
                    </button>
                  </div>
                </div>

                {/* Memory strip */}
                <div className="grid grid-cols-5 gap-1.5 shrink-0">
                  <SciKey
                    label="MC"
                    subtle
                    compact
                    onClick={() => setCalculatorMemory(0)}
                  />
                  <SciKey
                    label="MR"
                    subtle
                    compact
                    onClick={() =>
                      insertSciToken(
                        formatNumber(calc.memory, { grouping: false })
                      )
                    }
                  />
                  <SciKey
                    label="M+"
                    subtle
                    compact
                    onClick={() => {
                      if (sciLive?.ok)
                        setCalculatorMemory(calc.memory + sciLive.value);
                    }}
                  />
                  <SciKey
                    label="M−"
                    subtle
                    compact
                    onClick={() => {
                      if (sciLive?.ok)
                        setCalculatorMemory(calc.memory - sciLive.value);
                    }}
                  />
                  <SciKey
                    label="ANS"
                    subtle
                    compact
                    onClick={() => insertSciToken("ans")}
                  />
                </div>

                {/* 4x5 Scientific Matrix filling remaining height */}
                <div className="flex-1 grid grid-cols-4 grid-rows-5 gap-1.5 min-h-[220px]">
                  <SciKey
                    label={`${trigPrefix}sin${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}sin${trigSuffix}(`)
                    }
                  />
                  <SciKey
                    label={`${trigPrefix}cos${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}cos${trigSuffix}(`)
                    }
                  />
                  <SciKey
                    label={`${trigPrefix}tan${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}tan${trigSuffix}(`)
                    }
                  />
                  <SciKey label="abs" onClick={() => insertSciToken("abs(")} />

                  <SciKey label="ln" onClick={() => insertSciToken("ln(")} />
                  <SciKey label="log₁₀" onClick={() => insertSciToken("log(")} />
                  <SciKey label="log₂" onClick={() => insertSciToken("log2(")} />
                  <SciKey label="eˣ" onClick={() => insertSciToken("exp(")} />

                  <SciKey label="x²" onClick={() => insertSciToken("^2")} />
                  <SciKey label="xʸ" onClick={() => insertSciToken("^")} />
                  <SciKey label="√x" onClick={() => insertSciToken("sqrt(")} />
                  <SciKey label="∛x" onClick={() => insertSciToken("cbrt(")} />

                  <SciKey label="n!" onClick={() => insertSciToken("!")} />
                  <SciKey label="nCr" onClick={() => insertSciToken("nCr(")} />
                  <SciKey label="nPr" onClick={() => insertSciToken("nPr(")} />
                  <SciKey label="mod" onClick={() => insertSciToken(" mod ")} />

                  <SciKey label="π" onClick={() => insertSciToken("pi")} />
                  <SciKey label="e" onClick={() => insertSciToken("e")} />
                  <SciKey label="(" onClick={() => insertSciToken("(")} />
                  <SciKey label=")" onClick={() => insertSciToken(")")} />
                </div>
              </div>

              {/* Right Deck: Spacious Classic 4x5 Numpad */}
              <div
                className="flex-1 min-w-[240px] p-4 flex flex-col gap-2.5"
                style={{ backgroundColor: "var(--bg-canvas)" }}
              >
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.14em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  KEYPAD
                </div>

                <div className="flex-1 grid grid-cols-4 grid-rows-5 gap-1.5 min-h-[250px]">
                  <SciKey
                    label="C"
                    subtle
                    onClick={() => {
                      setSciError(null);
                      setCalculatorExpression("");
                      sciInputRef.current?.focus();
                    }}
                  />
                  <SciKey
                    label={<Delete className="w-4 h-4 stroke-[1.35]" />}
                    subtle
                    onClick={handleSciBackspace}
                  />
                  <SciKey
                    label="%"
                    subtle
                    onClick={() => insertSciToken("%")}
                  />
                  <SciKey label="÷" op onClick={() => insertSciToken("/")} />

                  <SciKey label="7" digit onClick={() => insertSciToken("7")} />
                  <SciKey label="8" digit onClick={() => insertSciToken("8")} />
                  <SciKey label="9" digit onClick={() => insertSciToken("9")} />
                  <SciKey label="×" op onClick={() => insertSciToken("*")} />

                  <SciKey label="4" digit onClick={() => insertSciToken("4")} />
                  <SciKey label="5" digit onClick={() => insertSciToken("5")} />
                  <SciKey label="6" digit onClick={() => insertSciToken("6")} />
                  <SciKey label="−" op onClick={() => insertSciToken("-")} />

                  <SciKey label="1" digit onClick={() => insertSciToken("1")} />
                  <SciKey label="2" digit onClick={() => insertSciToken("2")} />
                  <SciKey label="3" digit onClick={() => insertSciToken("3")} />
                  <SciKey label="+" op onClick={() => insertSciToken("+")} />

                  <SciKey label="±" subtle onClick={handleSciNegate} />
                  <SciKey label="0" digit onClick={() => insertSciToken("0")} />
                  <SciKey label="." digit onClick={() => insertSciToken(".")} />
                  <SciKey label="=" accent onClick={evaluateScientific} />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Persistent Searchable History Tape (matches Graph 272px rail) */}
          <aside
            className="w-[272px] shrink-0 border-l flex flex-col overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
            }}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.calcHistory} ({String(calc.history.length).padStart(2, "0")})
              </span>
              {calc.history.length > 0 && (
                <button
                  type="button"
                  onClick={clearCalculatorHistory}
                  className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                >
                  CLEAR
                </button>
              )}
            </div>

            {calc.history.length > 0 && (
              <div
                className="px-2.5 py-2 border-b flex items-center gap-1.5"
                style={{ borderColor: "var(--rule)" }}
              >
                <Search
                  className="w-3 h-3 stroke-[1.4] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Filter tape..."
                  className="flex-1 min-w-0 bg-transparent font-mono-tech text-[11px] outline-none placeholder:text-[var(--ink-faint)]"
                  style={{ color: "var(--ink-primary)" }}
                />
                {historyQuery && (
                  <button
                    type="button"
                    onClick={() => setHistoryQuery("")}
                    className="w-4 h-4 flex items-center justify-center cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredHistory.length === 0 ? (
                <div
                  className="py-12 px-4 text-center font-mono-tech text-[10.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {calc.history.length === 0
                    ? t.calcHistoryEmpty
                    : "No matching entries."}
                </div>
              ) : (
                filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="group p-2.5 rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors space-y-1"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setCalculatorExpression(item.expression)}
                        className="text-left font-mono-tech text-[11px] break-all cursor-pointer flex-1"
                        style={{ color: "var(--ink-muted)" }}
                        title="Recall expression"
                      >
                        {item.expression}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHistoryItem(item.id)}
                        className="w-4 h-4 flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                        title="Remove"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            item.id,
                            formatNumber(item.numericValue, { grouping: false })
                          )
                        }
                        className="font-mono-tech text-[13px] cursor-pointer hover:underline"
                        style={{
                          color:
                            copiedId === item.id
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                        }}
                        title="Copy result"
                      >
                        = {copiedId === item.id ? t.copied : item.result}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendExpressionToSheet(item.expression)}
                        className="opacity-0 group-hover:opacity-100 font-mono-tech text-[9px] flex items-center gap-0.5 hover:underline cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                        title="Send to Scratchpad"
                      >
                        <FilePlus2 className="w-2.5 h-2.5" />
                        <span>SHEET</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
  );
}

function SciKey({
  label,
  onClick,
  digit = false,
  op = false,
  subtle = false,
  accent = false,
  compact = false,
}: {
  label: ReactNode;
  onClick: () => void;
  digit?: boolean;
  op?: boolean;
  subtle?: boolean;
  accent?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${
        compact ? "h-7 text-[10.5px]" : digit ? "text-[15px]" : "text-[12px]"
      } rounded-[2px] border flex items-center justify-center font-mono-tech cursor-pointer transition-colors duration-75 hover:brightness-95 active:scale-[0.98]`}
      style={{
        backgroundColor: accent
          ? "var(--accent)"
          : digit
          ? "var(--bg-elevated)"
          : subtle
          ? "var(--bg-surface)"
          : "var(--bg-canvas)",
        borderColor: accent ? "var(--accent)" : "var(--rule)",
        color: accent
          ? "var(--accent-ink)"
          : op
          ? "var(--accent)"
          : subtle
          ? "var(--ink-muted)"
          : "var(--ink-primary)",
      }}
    >
      {label}
    </button>
  );
}

