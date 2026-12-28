import { ArrowLeftRight, Check, Copy } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import type { ConverterCategory } from "./shared";

const { Dropdown } = getAtervesSdk().ui;

export interface UnitConversionRow {
  id: string;
  label: string;
  formatted: string;
  raw: string;
}

interface UnitConverterToolProps {
  unitCat: ConverterCategory;
  unitAmount: string;
  setUnitAmount: (v: string) => void;
  fromUnit: string;
  setFromUnit: (v: string) => void;
  toUnit: string;
  setToUnit: (v: string) => void;
  unitList: { id: string; label: string }[];
  allUnitConversions: UnitConversionRow[];
  primaryUnitResult: string;
  copiedKey: string | null;
  copyText: (key: string, val: string) => void;
  handleCategoryChange: (next: ConverterCategory) => void;
}

export function UnitConverterTool({
  unitCat,
  unitAmount,
  setUnitAmount,
  fromUnit,
  setFromUnit,
  toUnit,
  setToUnit,
  unitList,
  allUnitConversions,
  primaryUnitResult,
  copiedKey,
  copyText,
  handleCategoryChange,
}: UnitConverterToolProps) {
  return (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Category Bar */}
            <div
              className="px-6 py-3 border-b flex items-center justify-between gap-3 shrink-0"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "data", label: "DATA SIZE" },
                    { id: "length", label: "LENGTH" },
                    { id: "mass", label: "MASS" },
                    { id: "time", label: "TIME" },
                    { id: "temp", label: "TEMPERATURE" },
                  ] as { id: ConverterCategory; label: string }[]
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat.id)}
                    className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[10px] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        unitCat === cat.id ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        unitCat === cat.id
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                      color:
                        unitCat === cat.id
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Conversion Stage */}
            <div
              className="px-6 py-5 border-b shrink-0"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                {/* Input side */}
                <div className="space-y-1.5 min-w-0">
                  <Dropdown
                    variant="field"
                    size="sm"
                    mono
                    value={fromUnit}
                    options={unitList.map((u) => ({
                      value: u.id,
                      label: u.label,
                    }))}
                    onChange={setFromUnit}
                    ariaLabel="Source unit"
                  />
                  <input
                    type="number"
                    value={unitAmount}
                    onChange={(e) => setUnitAmount(e.target.value)}
                    className="w-full h-12 px-3 rounded-[2px] border font-mono-tech text-[22px] font-light outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>

                {/* Swap Button */}
                <button
                  type="button"
                  onClick={() => {
                    const prevFrom = fromUnit;
                    setFromUnit(toUnit);
                    setToUnit(prevFrom);
                  }}
                  className="mt-5 w-9 h-9 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-secondary)",
                  }}
                  title="Swap units"
                >
                  <ArrowLeftRight className="w-4 h-4 stroke-[1.35]" />
                </button>

                {/* Output side */}
                <div className="space-y-1.5 min-w-0">
                  <Dropdown
                    variant="field"
                    size="sm"
                    mono
                    value={toUnit}
                    options={unitList.map((u) => ({
                      value: u.id,
                      label: u.label,
                    }))}
                    onChange={setToUnit}
                    ariaLabel="Target unit"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("unit-main", primaryUnitResult)}
                    className="w-full h-12 px-3 rounded-[2px] border flex items-center justify-between gap-2 font-mono-tech text-[22px] font-light cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--accent)",
                    }}
                    title="Click to copy"
                  >
                    <span className="truncate">{primaryUnitResult}</span>
                    {copiedKey === "unit-main" ? (
                      <Check className="w-4 h-4 stroke-[1.6] shrink-0" />
                    ) : (
                      <Copy
                        className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Full-Bleed All-Units Reference Table */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div
                className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase mb-2.5"
                style={{ color: "var(--ink-faint)" }}
              >
                ALL EQUIVALENTS ({unitCat.toUpperCase()})
              </div>
              <div
                className="border rounded-[2px] divide-y"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                {allUnitConversions.map((row) => {
                  const isSelected = row.id === toUnit;
                  const isCopied = copiedKey === `u-${row.id}`;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => copyText(`u-${row.id}`, row.raw)}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-left"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="font-mono-tech text-[10px] w-10 shrink-0"
                          style={{
                            color: isSelected
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                          }}
                        >
                          {row.id}
                        </span>
                        <span
                          className="text-[12px] font-light truncate"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {row.label}
                        </span>
                      </div>
                      <span
                        className="font-mono-tech text-[13px] shrink-0"
                        style={{
                          color: isCopied || isSelected
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                        }}
                      >
                        {isCopied ? "COPIED" : row.formatted}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
  );
}
