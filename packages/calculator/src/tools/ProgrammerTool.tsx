import { Check, Copy } from "lucide-react";

interface ProgrammerToolProps {
  bitWidth: 8 | 16 | 32;
  setBitWidth: (w: 8 | 16 | 32) => void;
  progVal: number;
  setProgVal: (v: number) => void;
  maskInput: string;
  setMaskInput: (v: string) => void;
  mask: number;
  maskedVal: number;
  signedVal: number;
  parsedB: number;
  bitIndices: number[];
  hexStr: string;
  decStr: string;
  octStr: string;
  binStr: string;
  copiedKey: string | null;
  copyText: (key: string, val: string) => void;
  setFromBase: (raw: string, radix: 16 | 10 | 8 | 2) => void;
  toggleBit: (bitIndex: number) => void;
}

export function ProgrammerTool({
  bitWidth,
  setBitWidth,
  setProgVal,
  maskInput,
  setMaskInput,
  mask,
  maskedVal,
  signedVal,
  parsedB,
  bitIndices,
  hexStr,
  decStr,
  octStr,
  binStr,
  copiedKey,
  copyText,
  setFromBase,
  toggleBit,
}: ProgrammerToolProps) {
  return (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Top Bar: Width + Signed/Unsigned + Shift/Unary Ops */}
            <div
              className="px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center gap-2">
                {([8, 16, 32] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setBitWidth(w)}
                    className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[10px] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        bitWidth === w ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        bitWidth === w
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                      color:
                        bitWidth === w ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  >
                    {w}-BIT
                  </button>
                ))}
                <span
                  className="ml-2 font-mono-tech text-[10.5px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  SIGNED: <strong style={{ color: "var(--ink-primary)", fontWeight: 400 }}>{signedVal}</strong>
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-1.5">
                {[
                  { label: "<< 1", fn: () => setProgVal(((maskedVal << 1) & mask) >>> 0) },
                  { label: ">> 1", fn: () => setProgVal((maskedVal >>> 1) >>> 0) },
                  { label: "NOT ~", fn: () => setProgVal(((~maskedVal) & mask) >>> 0) },
                  { label: "+1", fn: () => setProgVal(((maskedVal + 1) & mask) >>> 0) },
                  { label: "−1", fn: () => setProgVal(((maskedVal - 1) & mask) >>> 0) },
                  { label: "ALL 1s", fn: () => setProgVal(mask >>> 0) },
                  { label: "ZERO", fn: () => setProgVal(0) },
                ].map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={op.fn}
                    className="h-6 px-2 rounded-[2px] border font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--rule)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Bit Grid Stage */}
            <div
              className="px-6 py-5 border-b shrink-0 space-y-2.5"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em] uppercase">
                <span style={{ color: "var(--ink-faint)" }}>
                  BIT REGISTER — CLICK BITS TO TOGGLE
                </span>
                <span style={{ color: "var(--ink-muted)" }}>
                  0b{binStr.replace(/(.{4})(?=.)/g, "$1_")}
                </span>
              </div>
              <div className="flex flex-wrap gap-y-3 gap-x-4">
                {Array.from({ length: bitWidth / 4 }, (_, nibbleIdx) => {
                  const startBit = bitWidth - 1 - nibbleIdx * 4;
                  const slice = bitIndices.slice(
                    nibbleIdx * 4,
                    nibbleIdx * 4 + 4
                  );
                  return (
                    <div key={startBit} className="space-y-1">
                      <div
                        className="font-mono-tech text-[8.5px] flex justify-between px-0.5"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        <span>{startBit}</span>
                        <span>{startBit - 3}</span>
                      </div>
                      <div className="flex gap-1">
                        {slice.map((bitIdx) => {
                          const on = ((maskedVal >>> bitIdx) & 1) === 1;
                          return (
                            <button
                              key={bitIdx}
                              type="button"
                              onClick={() => toggleBit(bitIdx)}
                              className="w-7 h-8 rounded-[2px] border font-mono-tech text-[12px] cursor-pointer transition-colors"
                              style={{
                                backgroundColor: on
                                  ? "var(--accent)"
                                  : "var(--bg-surface)",
                                borderColor: on
                                  ? "var(--accent)"
                                  : "var(--rule)",
                                color: on
                                  ? "var(--accent-ink)"
                                  : "var(--ink-faint)",
                              }}
                              title={`Bit ${bitIdx} (2^${bitIdx} = ${2 ** bitIdx})`}
                            >
                              {on ? "1" : "0"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom 2-Column Split: Bases | Bitwise Operand B */}
            <div className="flex-1 flex min-h-0 overflow-y-auto">
              {/* Left: Editable Base Inputs */}
              <div
                className="flex-1 p-6 border-r space-y-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  BASE REPRESENTATIONS (A)
                </div>

                <div className="space-y-2">
                  {(
                    [
                      { key: "HEX", prefix: "0x", val: hexStr, radix: 16 as const },
                      { key: "DEC", prefix: "", val: decStr, radix: 10 as const },
                      { key: "OCT", prefix: "0o", val: octStr, radix: 8 as const },
                      { key: "BIN", prefix: "0b", val: binStr, radix: 2 as const },
                    ]
                  ).map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center gap-2.5 px-3 h-10 rounded-[2px] border"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <span
                        className="font-mono-tech text-[10.5px] w-9 shrink-0"
                        style={{ color: "var(--accent)" }}
                      >
                        {row.key}
                      </span>
                      <input
                        type="text"
                        value={row.val}
                        onChange={(e) => setFromBase(e.target.value, row.radix)}
                        className="flex-1 min-w-0 bg-transparent font-mono-tech text-[13px] outline-none"
                        style={{ color: "var(--ink-primary)" }}
                      />
                      <button
                        type="button"
                        onClick={() => copyText(row.key, `${row.prefix}${row.val}`)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                        style={{
                          color:
                            copiedKey === row.key
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                        }}
                        title={`Copy ${row.key}`}
                      >
                        {copiedKey === row.key ? (
                          <Check className="w-3 h-3 stroke-[1.6]" />
                        ) : (
                          <Copy className="w-3 h-3 stroke-[1.35]" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Bitwise Mask / Operand B Lab */}
              <div className="w-[320px] shrink-0 p-6 space-y-3">
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  BITWISE MASK LAB (B)
                </div>

                <div
                  className="flex items-center gap-2 px-3 h-9 rounded-[2px] border"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule-strong)",
                  }}
                >
                  <span
                    className="font-mono-tech text-[10px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    B =
                  </span>
                  <input
                    type="text"
                    value={maskInput}
                    onChange={(e) => setMaskInput(e.target.value)}
                    placeholder="0x0F, 0b1111, or 15"
                    className="flex-1 min-w-0 bg-transparent font-mono-tech text-[12.5px] outline-none"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                <div className="space-y-1.5 pt-1">
                  {[
                    { label: "A AND B", val: ((maskedVal & parsedB) & mask) >>> 0 },
                    { label: "A OR B", val: ((maskedVal | parsedB) & mask) >>> 0 },
                    { label: "A XOR B", val: ((maskedVal ^ parsedB) & mask) >>> 0 },
                  ].map((res) => (
                    <div
                      key={res.label}
                      className="px-3 py-2 rounded-[2px] border flex items-center justify-between gap-2 font-mono-tech text-[11px]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <div>
                        <div
                          className="text-[9.5px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {res.label}
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          0x{res.val.toString(16).toUpperCase()}{" "}
                          <span style={{ color: "var(--ink-muted)" }}>
                            ({res.val})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProgVal(res.val)}
                        className="h-6 px-2 rounded-[2px] border text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--accent)",
                        }}
                      >
                        APPLY
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
  );
}
