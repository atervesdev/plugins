import type { RefObject } from "react";
import {
  Check,
  Copy,
  FilePlus2,
  NotebookPen,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "@aterves/plugin-sdk";
import { evaluateSheet, formatNumber } from "./engine";
import {
  createCalcSheet,
  deleteCalcSheet,
  getCalculatorState,
  selectCalcSheet,
  updateCalcSheet,
} from "./store";

type CalculatorState = ReturnType<typeof getCalculatorState>;

interface ScratchpadPanelProps {
  t: Dictionary;
  calc: CalculatorState;
  activeSheet: CalculatorState["sheets"][number] | null;
  sheetEval: ReturnType<typeof evaluateSheet>;
  definedVars: [string, number][];
  copiedId: string | null;
  savedNoteFlash: boolean;
  renamingSheetId: string | null;
  renameDraft: string;
  renameInputRef: RefObject<HTMLInputElement | null>;
  setRenameDraft: (v: string) => void;
  setRenamingSheetId: (v: string | null) => void;
  beginRenameSheet: (id: string, title: string) => void;
  commitRenameSheet: () => void;
  copyValue: (id: string, text: string) => void;
  handleSaveSheetToNotes: () => Promise<void>;
}

export function ScratchpadPanel({
  t,
  calc,
  activeSheet,
  sheetEval,
  definedVars,
  copiedId,
  savedNoteFlash,
  renamingSheetId,
  renameDraft,
  renameInputRef,
  setRenameDraft,
  setRenamingSheetId,
  beginRenameSheet,
  commitRenameSheet,
  copyValue,
  handleSaveSheetToNotes,
}: ScratchpadPanelProps) {
  return (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Sheet List */}
          <aside
            className="w-[232px] shrink-0 border-r flex flex-col overflow-hidden select-none"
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
                SHEETS ({String(calc.sheets.length).padStart(2, "0")})
              </span>
              <button
                type="button"
                onClick={() => createCalcSheet()}
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
                title={t.calcNewSheet}
              >
                <Plus className="w-3 h-3 stroke-[1.5]" />
                <span>NEW</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {calc.sheets.length === 0 ? (
                <div
                  className="px-3 py-8 text-center font-mono-tech text-[10px] leading-relaxed"
                  style={{ color: "var(--ink-faint)" }}
                >
                  NO SHEETS
                </div>
              ) : (
                calc.sheets.map((sheet) => {
                  const active = activeSheet?.id === sheet.id;
                  const isRenaming = renamingSheetId === sheet.id;
                  return (
                    <div
                      key={sheet.id}
                      className="group flex items-center gap-0.5 rounded-[2px] pr-1 transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--bg-active)"
                          : "transparent",
                      }}
                    >
                      {isRenaming ? (
                        <div className="flex-1 flex items-center gap-1 px-1.5 py-1 min-w-0">
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={commitRenameSheet}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitRenameSheet();
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setRenamingSheetId(null);
                              }
                            }}
                            className="flex-1 min-w-0 h-6 px-1.5 rounded-[2px] border text-[12px] outline-none"
                            style={{
                              backgroundColor: "var(--bg-canvas)",
                              borderColor: "var(--accent)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => selectCalcSheet(sheet.id)}
                            onDoubleClick={() =>
                              beginRenameSheet(sheet.id, sheet.title)
                            }
                            className="flex-1 min-w-0 px-2 py-1.5 text-left flex items-center gap-2 cursor-pointer"
                            title="Double-click to rename"
                          >
                            <span
                              className="w-1 h-1 rounded-full shrink-0"
                              style={{
                                backgroundColor: active
                                  ? "var(--accent)"
                                  : "var(--ink-faint)",
                              }}
                            />
                            <span
                              className="text-[12px] truncate"
                              style={{
                                color: active
                                  ? "var(--ink-primary)"
                                  : "var(--ink-secondary)",
                                fontWeight: active ? 400 : 300,
                              }}
                            >
                              {sheet.title || "Untitled"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              beginRenameSheet(sheet.id, sheet.title);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-opacity"
                            style={{ color: "var(--ink-muted)" }}
                            title="Rename sheet"
                            aria-label="Rename sheet"
                          >
                            <Pencil className="w-2.5 h-2.5 stroke-[1.4]" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (renamingSheetId === sheet.id) {
                                setRenamingSheetId(null);
                              }
                              deleteCalcSheet(sheet.id);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-opacity"
                            style={{ color: "var(--ink-muted)" }}
                            title="Delete sheet"
                            aria-label="Delete sheet"
                          >
                            <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Active Variables Summary */}
            {activeSheet && definedVars.length > 0 && (
              <div
                className="p-3 border-t space-y-1.5 max-h-[190px] overflow-y-auto"
                style={{ borderColor: "var(--rule)" }}
              >
                <div
                  className="font-mono-tech text-[9px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  VARIABLES
                </div>
                <div className="space-y-1">
                  {definedVars.map(([name, val]) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        copyValue(
                          `var-${name}`,
                          formatNumber(val, { grouping: false })
                        )
                      }
                      className="w-full flex items-center justify-between gap-2 font-mono-tech text-[10.5px] px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      title="Click to copy value"
                    >
                      <span
                        className="truncate"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {name}
                      </span>
                      <span
                        className="shrink-0"
                        style={{
                          color:
                            copiedId === `var-${name}`
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                        }}
                      >
                        {formatNumber(val, { grouping: true, maxDecimals: 4 })}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Center & Right: Active Sheet or Clean Empty State */}
          {!activeSheet ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 select-none">
              <NotebookPen
                className="w-6 h-6 stroke-[1.2]"
                style={{ color: "var(--ink-faint)" }}
              />
              <div
                className="text-[13px] font-light"
                style={{ color: "var(--ink-secondary)" }}
              >
                No scratchpad sheets open.
              </div>
              <p
                className="text-[11.5px] font-light max-w-[300px]"
                style={{ color: "var(--ink-muted)" }}
              >
                Create a math sheet to write multi-line calculations, variables, and studio estimates.
              </p>
              <button
                type="button"
                onClick={() => createCalcSheet()}
                className="mt-1 h-8 px-3.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10.5px] tracking-[0.08em] uppercase cursor-pointer hover:brightness-95 transition-all"
                style={{
                  backgroundColor: "var(--accent)",
                  borderColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
                <span>{t.calcNewSheet}</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Sheet Title & Action Bar */}
              <div
                className="h-[42px] shrink-0 px-5 border-b flex items-center justify-between gap-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0 max-w-[360px]">
                  <Pencil
                    className="w-3 h-3 stroke-[1.35] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  />
                  <input
                    type="text"
                    value={activeSheet.title}
                    onChange={(e) =>
                      updateCalcSheet(activeSheet.id, { title: e.target.value })
                    }
                    placeholder="Untitled sheet..."
                    className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border border-transparent hover:border-[var(--rule)] focus:border-[var(--rule-strong)] bg-transparent focus:bg-[var(--bg-surface)] text-[13px] font-normal outline-none transition-colors placeholder:text-[var(--ink-faint)]"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateCalcSheet(activeSheet.id, { content: "" })
                    }
                    className="h-6 px-2 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    CLEAR
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveSheetToNotes()}
                    className="h-6 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: savedNoteFlash
                        ? "var(--accent)"
                        : "var(--rule-strong)",
                      color: savedNoteFlash
                        ? "var(--accent)"
                        : "var(--ink-primary)",
                    }}
                  >
                    {savedNoteFlash ? (
                      <Check className="w-3 h-3 stroke-[1.6]" />
                    ) : (
                      <StickyNote className="w-3 h-3 stroke-[1.4]" />
                    )}
                    <span>
                      {savedNoteFlash
                        ? t.notesSaved.toUpperCase()
                        : "SAVE TO NOTES"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCalcSheet(activeSheet.id)}
                    className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                    title="Delete sheet"
                    aria-label="Delete sheet"
                  >
                    <Trash2 className="w-3 h-3 stroke-[1.35]" />
                  </button>
                </div>
              </div>

              {/* Line-by-line Editor + Live Gutter */}
              <div className="flex-1 overflow-y-auto flex min-h-0">
                <div className="flex-1 min-w-0 flex">
                  <div
                    className="w-10 shrink-0 py-4 pr-2 text-right font-mono-tech text-[11px] leading-[28px] select-none"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {sheetEval.lines.map((line) => (
                      <div key={line.lineNumber}>
                        {String(line.lineNumber).padStart(2, "0")}
                      </div>
                    ))}
                  </div>
                  <textarea
                    value={activeSheet.content}
                    onChange={(e) =>
                      updateCalcSheet(activeSheet.id, {
                        content: e.target.value,
                      })
                    }
                    spellCheck={false}
                    rows={Math.max(18, sheetEval.lines.length + 4)}
                    placeholder="# Type math expressions or variables (e.g. x = 1920 * 1080)"
                    className="flex-1 min-w-0 py-4 pr-4 bg-transparent font-mono-tech text-[13px] leading-[28px] outline-none resize-none overflow-hidden placeholder:text-[var(--ink-faint)]"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                {/* Right-aligned Live Evaluated Results Column */}
                <div
                  className="w-[228px] shrink-0 border-l py-4 px-3 font-mono-tech text-[12.5px] leading-[28px] select-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule)",
                  }}
                >
                  {sheetEval.lines.map((line) => {
                    const id = `line-${line.lineNumber}`;
                    if (line.kind === "value" && line.formatted !== undefined) {
                      const isCopied = copiedId === id;
                      return (
                        <button
                          key={line.lineNumber}
                          type="button"
                          onClick={() =>
                            copyValue(
                              id,
                              formatNumber(line.value ?? 0, { grouping: false })
                            )
                          }
                          className="w-full h-[28px] px-1.5 rounded-[2px] flex items-center justify-end gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-right"
                          title="Click to copy result"
                        >
                          {line.assignedVar && (
                            <span
                              className="text-[9.5px] truncate max-w-[72px]"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {line.assignedVar}
                            </span>
                          )}
                          <span
                            className="truncate"
                            style={{
                              color: isCopied
                                ? "var(--accent)"
                                : "var(--ink-primary)",
                            }}
                          >
                            {isCopied ? t.copied : line.formatted}
                          </span>
                        </button>
                      );
                    }
                    if (line.kind === "error") {
                      return (
                        <div
                          key={line.lineNumber}
                          className="h-[28px] px-1.5 text-right text-[10.5px] truncate"
                          style={{ color: "var(--accent)", opacity: 0.75 }}
                          title={line.error}
                        >
                          {line.error}
                        </div>
                      );
                    }
                    return <div key={line.lineNumber} className="h-[28px]" />;
                  })}
                </div>
              </div>

              {/* Bottom Summary Telemetry Strip */}
              <div
                className="h-[34px] shrink-0 px-5 border-t flex items-center justify-between gap-4 font-mono-tech text-[10px] select-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
              >
                <span className="truncate">
                  FUNCTIONS: sin, cos, log, sqrt, gcd, nCr, avg, median · VARS: ans, prev, total
                </span>
                <div className="flex items-center gap-4 shrink-0">
                  <span>LINES {String(sheetEval.count).padStart(2, "0")}</span>
                  {sheetEval.count > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            "sum",
                            formatNumber(sheetEval.sum, { grouping: false })
                          )
                        }
                        className="hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                        title="Click to copy sum"
                      >
                        SUM{" "}
                        {formatNumber(sheetEval.sum, {
                          grouping: true,
                          maxDecimals: 4,
                        })}
                      </button>
                      <span>
                        AVG{" "}
                        {formatNumber(sheetEval.sum / sheetEval.count, {
                          grouping: true,
                          maxDecimals: 4,
                        })}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
  );
}
