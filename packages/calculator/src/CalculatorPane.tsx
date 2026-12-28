import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Calculator,
  FunctionSquare,
  LineChart,
  NotebookPen,
  PictureInPicture2,
  Wrench,
} from "lucide-react";
import { getAtervesSdk, type Dictionary, type Locale } from "@aterves/plugin-sdk";
import { evaluateExpression, evaluateSheet, formatNumber } from "./engine";
import { GraphCanvas } from "./GraphCanvas";
import { ScratchpadPanel } from "./ScratchpadPanel";
import { ScientificPanel } from "./ScientificPanel";
import {
  createCalcSheet,
  getCalculatorState,
  openFloatingCalculator,
  pushCalculatorHistory,
  setAngleMode,
  setCalculatorExpression,
  setCalculatorPageMode,
  subscribeCalculator,
  updateCalcSheet,
  type CalculatorPageMode,
} from "./store";
import { ToolsPanel } from "./ToolsPanel";

const { ZineKanjiStamp } = getAtervesSdk().components;

interface CalculatorPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  onSaveToNote: (title: string, content: string) => Promise<void>;
}

const MODE_TABS: {
  id: CalculatorPageMode;
  labelKey: keyof Dictionary;
  icon: typeof NotebookPen;
}[] = [
  { id: "scratchpad", labelKey: "calcModeScratchpad", icon: NotebookPen },
  { id: "scientific", labelKey: "calcModeScientific", icon: FunctionSquare },
  { id: "graph", labelKey: "calcModeGraph", icon: LineChart },
  { id: "tools", labelKey: "calcModeTools", icon: Wrench },
];

export function CalculatorPane({
  t,
  bilingual,
  onSaveToNote,
}: CalculatorPaneProps) {
  const calc = useSyncExternalStore(subscribeCalculator, getCalculatorState);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNoteFlash, setSavedNoteFlash] = useState(false);
  const [hypMode, setHypMode] = useState(false);
  const [invMode, setInvMode] = useState(false);
  const [sciError, setSciError] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const sciInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingSheetId) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [renamingSheetId]);

  const activeSheet =
    (calc.activeSheetId
      ? calc.sheets.find((s) => s.id === calc.activeSheetId)
      : null) ??
    calc.sheets[0] ??
    null;

  const sheetEval = useMemo(
    () => evaluateSheet(activeSheet?.content ?? "", calc.angleMode),
    [activeSheet?.content, calc.angleMode]
  );

  const ansVars = useMemo(() => {
    const vars: Record<string, number> = { mem: calc.memory };
    if (calc.history.length > 0) {
      vars.ans = calc.history[0].numericValue;
      vars.prev = calc.history[0].numericValue;
    }
    return vars;
  }, [calc.history, calc.memory]);

  const sciLive = useMemo(() => {
    if (!calc.expression.trim()) return null;
    return evaluateExpression(calc.expression, calc.angleMode, ansVars);
  }, [calc.expression, calc.angleMode, ansVars]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return calc.history;
    return calc.history.filter(
      (h) =>
        h.expression.toLowerCase().includes(q) ||
        h.result.toLowerCase().includes(q)
    );
  }, [calc.history, historyQuery]);

  const copyValue = useCallback((id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1100);
  }, []);

  const beginRenameSheet = (id: string, currentTitle: string) => {
    setRenamingSheetId(id);
    setRenameDraft(currentTitle);
  };

  const commitRenameSheet = () => {
    if (!renamingSheetId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      updateCalcSheet(renamingSheetId, { title: trimmed });
    }
    setRenamingSheetId(null);
  };

  const insertSciToken = useCallback(
    (token: string) => {
      setSciError(null);
      const el = sciInputRef.current;
      const expr = calc.expression;
      if (el && document.activeElement === el) {
        const start = el.selectionStart ?? expr.length;
        const end = el.selectionEnd ?? expr.length;
        const next = expr.slice(0, start) + token + expr.slice(end);
        setCalculatorExpression(next);
        requestAnimationFrame(() => {
          el.focus();
          const pos = start + token.length;
          el.setSelectionRange(pos, pos);
        });
      } else {
        const next = expr + token;
        setCalculatorExpression(next);
        requestAnimationFrame(() => {
          el?.focus();
          el?.setSelectionRange(next.length, next.length);
        });
      }
    },
    [calc.expression]
  );

  const handleSciBackspace = useCallback(() => {
    setSciError(null);
    const el = sciInputRef.current;
    const expr = calc.expression;
    if (!expr) return;
    if (el && document.activeElement === el) {
      const start = el.selectionStart ?? expr.length;
      const end = el.selectionEnd ?? expr.length;
      if (start !== end) {
        setCalculatorExpression(expr.slice(0, start) + expr.slice(end));
        requestAnimationFrame(() => el.setSelectionRange(start, start));
        return;
      }
      if (start > 0) {
        setCalculatorExpression(expr.slice(0, start - 1) + expr.slice(end));
        requestAnimationFrame(() => el.setSelectionRange(start - 1, start - 1));
        return;
      }
    }
    setCalculatorExpression(expr.slice(0, -1));
  }, [calc.expression]);

  const handleSciNegate = useCallback(() => {
    const trimmed = calc.expression.trim();
    if (!trimmed) {
      setCalculatorExpression("-");
      return;
    }
    if (trimmed.startsWith("-(") && trimmed.endsWith(")")) {
      setCalculatorExpression(trimmed.slice(2, -1));
    } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      setCalculatorExpression(
        trimmed.startsWith("-") ? trimmed.slice(1) : `-${trimmed}`
      );
    } else {
      setCalculatorExpression(`-(${trimmed})`);
    }
  }, [calc.expression]);

  const evaluateScientific = useCallback(() => {
    const raw = calc.expression.trim();
    if (!raw) return;
    const outcome = evaluateExpression(raw, calc.angleMode, ansVars);
    if (outcome.ok) {
      setSciError(null);
      pushCalculatorHistory(raw, outcome.formatted, outcome.value);
      setCalculatorExpression(formatNumber(outcome.value, { grouping: false }));
    } else {
      setSciError(outcome.error);
    }
  }, [calc.expression, calc.angleMode, ansVars]);

  const sendExpressionToSheet = useCallback(
    (expr: string) => {
      const clean = expr.trim();
      if (!clean) return;
      if (!activeSheet) {
        createCalcSheet(undefined, clean);
      } else {
        const sep = activeSheet.content.trim() ? "\n" : "";
        updateCalcSheet(activeSheet.id, {
          content: `${activeSheet.content}${sep}${clean}`,
        });
      }
      setCalculatorPageMode("scratchpad");
    },
    [activeSheet]
  );

  const handleSaveSheetToNotes = async () => {
    if (!activeSheet) return;
    const lines = sheetEval.lines.map((line) => {
      if (line.kind === "value" && line.formatted) {
        return `${line.raw}  // = ${line.formatted}`;
      }
      return line.raw;
    });
    const md = ["```txt", ...lines, "```"].join("\n");
    await onSaveToNote(`Calc — ${activeSheet.title || "Untitled"}`, md);
    setSavedNoteFlash(true);
    window.setTimeout(() => setSavedNoteFlash(false), 1500);
  };

  const definedVars = Object.entries(sheetEval.vars).filter(
    ([k]) => k !== "ans" && k !== "prev" && k !== "total"
  );

  const trigPrefix = invMode ? "a" : "";
  const trigSuffix = hypMode ? "h" : "";

  return (
    <main
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Editorial Top Header Bar */}
      <header
        className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between gap-4 select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Calculator
            className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <span
            className="aterves-title text-[12px] tracking-[0.1em] uppercase truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.calcTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="算" label="電卓" />}
        </div>

        {/* Mode Switcher */}
        <div
          className="flex items-center p-0.5 rounded-[2px] border"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--rule)",
          }}
        >
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = calc.pageMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCalculatorPageMode(tab.id)}
                className="h-6 px-2.5 rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.06em] uppercase cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <Icon
                  className="w-3 h-3 stroke-[1.4]"
                  style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                />
                <span>{t[tab.labelKey]}</span>
              </button>
            );
          })}
        </div>

        {/* Right Controls: DEG/RAD + Pop to Floating */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAngleMode(calc.angleMode === "deg" ? "rad" : "deg")}
            className="h-6 px-2 rounded-[2px] border font-mono-tech text-[10px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="Switch Degrees / Radians"
          >
            {calc.angleMode.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => openFloatingCalculator()}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
            title={`${t.calcQuickTitle} (Alt+C)`}
          >
            <PictureInPicture2 className="w-3 h-3 stroke-[1.4]" />
            <span>FLOAT</span>
          </button>
        </div>
      </header>

      {calc.pageMode === "scratchpad" && (
        <ScratchpadPanel
          t={t}
          calc={calc}
          activeSheet={activeSheet}
          sheetEval={sheetEval}
          definedVars={definedVars}
          copiedId={copiedId}
          savedNoteFlash={savedNoteFlash}
          renamingSheetId={renamingSheetId}
          renameDraft={renameDraft}
          renameInputRef={renameInputRef}
          setRenameDraft={setRenameDraft}
          setRenamingSheetId={setRenamingSheetId}
          beginRenameSheet={beginRenameSheet}
          commitRenameSheet={commitRenameSheet}
          copyValue={copyValue}
          handleSaveSheetToNotes={handleSaveSheetToNotes}
        />
      )}

      {calc.pageMode === "scientific" && (
        <ScientificPanel
          t={t}
          calc={calc}
          sciLive={sciLive}
          sciError={sciError}
          setSciError={setSciError}
          invMode={invMode}
          setInvMode={setInvMode}
          hypMode={hypMode}
          setHypMode={setHypMode}
          trigPrefix={trigPrefix}
          trigSuffix={trigSuffix}
          sciInputRef={sciInputRef}
          historyQuery={historyQuery}
          setHistoryQuery={setHistoryQuery}
          filteredHistory={filteredHistory}
          copiedId={copiedId}
          copyValue={copyValue}
          insertSciToken={insertSciToken}
          handleSciBackspace={handleSciBackspace}
          handleSciNegate={handleSciNegate}
          evaluateScientific={evaluateScientific}
          sendExpressionToSheet={sendExpressionToSheet}
        />
      )}

      {calc.pageMode === "graph" && (
        <GraphCanvas functions={calc.graphFunctions} angleMode={calc.angleMode} />
      )}

      {calc.pageMode === "tools" && <ToolsPanel />}
    </main>
  );
}
