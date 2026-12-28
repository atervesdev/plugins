import { TrendingDown, TrendingUp } from "lucide-react";
import { type Locale } from "@aterves/plugin-sdk";
import { formatLedgerMoney, type ExpenseCurrency, type ExpenseEntry } from "./api";
import { formatMonthLabel } from "./dateUtils";

export interface CategoryStat {
  name: string;
  value: number;
  sharePct: number;
  budget: number | null;
}

export interface MonthlyTrendPoint {
  ym: string;
  label: string;
  income: number;
  expense: number;
}

interface ExpensesAnalyticsProps {
  monthEntries: ExpenseEntry[];
  month: string;
  locale: Locale;
  city: string;
  displayCurrency: ExpenseCurrency;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  totalBudget: number | null;
  totalBudgetPct: number | null;
  categoryStats: CategoryStat[];
  categoryFilter: string;
  monthlyTrend: MonthlyTrendPoint[];
  maxTrend: number;
  onEditBudget: () => void;
  onToggleCategory: (category: string) => void;
  onSelectMonth: (ym: string) => void;
}

export function ExpensesAnalytics({
  monthEntries,
  month,
  locale,
  city,
  displayCurrency,
  totalIncome,
  totalExpense,
  netBalance,
  totalBudget,
  totalBudgetPct,
  categoryStats,
  categoryFilter,
  monthlyTrend,
  maxTrend,
  onEditBudget,
  onToggleCategory,
  onSelectMonth,
}: ExpensesAnalyticsProps) {
  return (
    <>
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div
          className="border rounded-[3px] p-4"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>EXPENSES · 支出</span>
            <TrendingDown className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
          </div>
          <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
            {formatLedgerMoney(totalExpense, displayCurrency)}
          </div>
          <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
            {monthEntries.filter((e) => e.kind === "expense").length} entries
          </div>
        </div>

        <div
          className="border rounded-[3px] p-4"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>INCOME · 収入</span>
            <TrendingUp className="w-3.5 h-3.5" style={{ color: "var(--ink-secondary)" }} />
          </div>
          <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
            {formatLedgerMoney(totalIncome, displayCurrency)}
          </div>
          <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
            {monthEntries.filter((e) => e.kind === "income").length} entries
          </div>
        </div>

        <div
          className="border rounded-[3px] p-4"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            PERIOD NET · 収支
          </div>
          <div
            className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums"
            style={{ color: netBalance < 0 ? "var(--accent)" : "var(--ink-primary)" }}
          >
            {netBalance >= 0 ? "+" : ""}
            {formatLedgerMoney(netBalance, displayCurrency)}
          </div>
          <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
            {totalIncome > 0
              ? `${Math.round(((totalIncome - totalExpense) / totalIncome) * 100)}% savings rate`
              : "Normalized to " + displayCurrency}
          </div>
        </div>

        <div
          className="border rounded-[3px] p-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor:
              totalBudgetPct !== null && totalBudgetPct >= 100
                ? "var(--accent)"
                : "var(--rule)",
          }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>MONTHLY BUDGET</span>
            <button
              type="button"
              onClick={onEditBudget}
              className="hover:underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              EDIT
            </button>
          </div>
          {totalBudget ? (
            <>
              <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                {totalBudgetPct}%
              </div>
              <div className="mt-1.5 space-y-1">
                <div className="h-[3px] w-full" style={{ backgroundColor: "var(--rule)" }}>
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.min(100, totalBudgetPct ?? 0)}%`,
                      backgroundColor: "var(--accent)",
                    }}
                  />
                </div>
                <div className="font-mono-tech text-[9px] truncate" style={{ color: "var(--ink-faint)" }}>
                  Cap {formatLedgerMoney(totalBudget, displayCurrency)}
                </div>
              </div>
            </>
          ) : (
            <div className="mt-2">
              <div className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                No monthly cap set
              </div>
              <button
                type="button"
                onClick={onEditBudget}
                className="mt-1 font-mono-tech text-[10px] hover:underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                + Set Budget Cap
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Analytics Row: Category Breakdown + 6-Month Cashflow */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4">
        <div
          className="border rounded-[3px] p-4 space-y-3"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>SPENDING BY CATEGORY</span>
            <span>{formatMonthLabel(month, locale, city).toUpperCase()}</span>
          </div>
          {categoryStats.length === 0 ? (
            <div className="py-6 text-center text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
              No expenses logged for this period yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {categoryStats.slice(0, 6).map((c) => {
                const overBudget = c.budget !== null && c.value > c.budget;
                const barPct =
                  c.budget && c.budget > 0
                    ? Math.min(100, Math.round((c.value / c.budget) * 100))
                    : Math.max(4, c.sharePct);
                return (
                  <div key={c.name} className="space-y-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => onToggleCategory(c.name)}
                        className="hover:underline cursor-pointer truncate"
                        style={{
                          color:
                            categoryFilter === c.name
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                        }}
                      >
                        {c.name}
                      </button>
                      <div className="font-mono-tech text-[10.5px] tabular-nums flex items-center gap-2 shrink-0">
                        <span style={{ color: overBudget ? "var(--accent)" : "var(--ink-primary)" }}>
                          {formatLedgerMoney(c.value, displayCurrency)}
                        </span>
                        {c.budget !== null ? (
                          <span className="text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                            / {formatLedgerMoney(c.budget, displayCurrency)}
                          </span>
                        ) : (
                          <span className="text-[9.5px] w-8 text-right" style={{ color: "var(--ink-faint)" }}>
                            {c.sharePct}%
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="h-[4px] w-full rounded-[1px]" style={{ backgroundColor: "var(--rule)" }}>
                      <div
                        className="h-full rounded-[1px]"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: overBudget ? "var(--accent)" : "var(--ink-secondary)",
                          opacity: overBudget ? 1 : 0.72,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div
          className="border rounded-[3px] p-4 flex flex-col justify-between"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>6-MONTH CASHFLOW</span>
            <span className="flex items-center gap-2">
              <span style={{ color: "var(--ink-secondary)" }}>■ IN</span>
              <span style={{ color: "var(--accent)" }}>■ OUT</span>
            </span>
          </div>
          <div className="h-[136px] flex items-end gap-3 pt-4">
            {monthlyTrend.map((m) => {
              const inH = m.income > 0 ? Math.max(6, Math.round((m.income / maxTrend) * 100)) : 2;
              const outH = m.expense > 0 ? Math.max(6, Math.round((m.expense / maxTrend) * 100)) : 2;
              const active = m.ym === month;
              return (
                <button
                  key={m.ym}
                  type="button"
                  onClick={() => onSelectMonth(m.ym)}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer"
                  title={`${m.ym}\nIn: ${formatLedgerMoney(m.income, displayCurrency)}\nOut: ${formatLedgerMoney(m.expense, displayCurrency)}`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-1">
                    <div
                      className="w-[42%] rounded-t-[1px] transition-all"
                      style={{
                        height: `${inH}%`,
                        backgroundColor: "var(--ink-secondary)",
                        opacity: active ? 0.9 : 0.45,
                      }}
                    />
                    <div
                      className="w-[42%] rounded-t-[1px] transition-all"
                      style={{
                        height: `${outH}%`,
                        backgroundColor: "var(--accent)",
                        opacity: active ? 1 : 0.65,
                      }}
                    />
                  </div>
                  <span
                    className="font-mono-tech text-[9px]"
                    style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                  >
                    {m.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
