import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Sliders,
  Upload,
  Wallet,
} from "lucide-react";
import {
  getAtervesSdk,
  type DateFormatPreference,
  type Dictionary,
  type Locale,
  type WorkspaceEntry,
} from "@aterves/plugin-sdk";
import {
  bulkImportExpenses,
  computeWalletBalances,
  convertLedgerAmount,
  createExpense,
  createExpenseWallet,
  DEFAULT_FX_RATES,
  deleteExpense,
  deleteExpenseBudget,
  deleteExpenseWallet,
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCY_OPTIONS,
  fetchAndCacheFxRates,
  hydrateExpenseDisplayCurrency,
  INCOME_CATEGORIES,
  listExpenseBudgets,
  listExpenses,
  listExpenseWallets,
  loadCachedFxRates,
  loadExpenseDisplayCurrency,
  openExpensesCsvWithDialog,
  parseExpensesFromCsv,
  saveExpenseDisplayCurrency,
  saveExpensesCsvWithDialog,
  serializeExpensesToCsv,
  subscribeExpenseDisplayCurrency,
  updateExpense,
  updateExpenseWallet,
  upsertExpenseBudget,
  type ExpenseBudget,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseInput,
  type ExpenseKind,
  type ExpenseWallet,
  type FxRates,
} from "./api";
import { formatMonthLabel, getCurrentMonth, shiftMonth } from "./dateUtils";
import { ExpensesAnalytics } from "./ExpensesAnalytics";
import { BudgetModal, ExpenseFormModal, WalletManagerModal } from "./ExpenseModal";
import { LedgerTable } from "./LedgerTable";
import { QuickAddBar } from "./QuickAddBar";
import { WalletsStrip } from "./WalletsStrip";

const sdk = getAtervesSdk();

interface ExpensesPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onOpenReceiptPath: (path: string, workspaceId?: string) => void;
  locale: Locale;
  city: string;
  currency?: string;
  dateFormat: DateFormatPreference;
}

export function ExpensesPane({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
  onOpenReceiptPath,
  locale,
  city,
  currency,
  dateFormat,
}: ExpensesPaneProps) {
  const [allEntries, setAllEntries] = useState<ExpenseEntry[]>([]);
  const [wallets, setWallets] = useState<ExpenseWallet[]>([]);
  const [budgets, setBudgets] = useState<ExpenseBudget[]>([]);
  const [scope, setScope] = useState<"all" | "__personal__" | "workspace">("all");
  const [month, setMonth] = useState<string>(() => getCurrentMonth(city));
  const [walletFilter, setWalletFilter] = useState<string>("all");
  const [displayCurrency, setDisplayCurrency] = useState<ExpenseCurrency>(() =>
    loadExpenseDisplayCurrency()
  );
  useEffect(() => {
    void hydrateExpenseDisplayCurrency(currency).then(setDisplayCurrency);
    return subscribeExpenseDisplayCurrency((next) => setDisplayCurrency(next));
  }, [currency]);
  const [fxRates, setFxRates] = useState<FxRates>(DEFAULT_FX_RATES);

  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ExpenseKind>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [qKind, setQKind] = useState<ExpenseKind>("expense");
  const [qWalletId, setQWalletId] = useState<string>("");
  const [qTransferToId, setQTransferToId] = useState<string>("");
  const [qTitle, setQTitle] = useState("");
  const [qAmount, setQAmount] = useState("");
  const [qCurrency, setQCurrency] = useState<ExpenseCurrency>(displayCurrency);
  const [qCategory, setQCategory] = useState<string>(EXPENSE_CATEGORIES[0]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    const lower = msg.toLowerCase();
    if (lower.includes("first") || lower.includes("before") || lower.includes("no valid") || lower.includes("different")) {
      sdk.notifications.warning(msg, { category: "module", source: "Expense Ledger" });
    } else if (lower.includes("deleted") || lower.includes("removed")) {
      sdk.notifications.info(msg, { category: "module", source: "Expense Ledger" });
    } else {
      sdk.notifications.success(msg, { category: "module", source: "Expense Ledger" });
    }
  };

  const handleCurrencyChange = (next: ExpenseCurrency) => {
    setDisplayCurrency(next);
    saveExpenseDisplayCurrency(next);
  };

  const resolvedScopeKey = scope === "workspace" ? activeWorkspaceId : scope;

  const reloadAll = useCallback(async () => {
    try {
      const [fetchedEntries, fetchedWallets, fetchedBudgets] = await Promise.all([
        listExpenses("all", "all"),
        listExpenseWallets(),
        listExpenseBudgets(),
      ]);
      setAllEntries(fetchedEntries);
      setWallets(fetchedWallets);
      setBudgets(fetchedBudgets);
    } catch (err) {
      console.error("Failed to load expenses:", err);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
    return sdk.events.on("expenses:changed", () => {
      void reloadAll();
    });
  }, [reloadAll]);

  const activeWallets = useMemo(() => wallets.filter((w) => !w.archived), [wallets]);

  useEffect(() => {
    if (activeWallets.length === 0) return;
    if (walletFilter !== "all" && activeWallets.some((w) => w.id === walletFilter)) {
      setQWalletId(walletFilter);
      const w = activeWallets.find((it) => it.id === walletFilter);
      if (w && sdk.regional.isCurrencyPreference(w.currency)) setQCurrency(w.currency);
      return;
    }
    if (!qWalletId || !activeWallets.some((w) => w.id === qWalletId)) {
      const first = activeWallets[0];
      setQWalletId(first.id);
      if (sdk.regional.isCurrencyPreference(first.currency)) setQCurrency(first.currency);
    }
  }, [activeWallets, walletFilter, qWalletId]);

  useEffect(() => {
    if (qKind === "transfer" && (!qTransferToId || qTransferToId === qWalletId)) {
      const other = activeWallets.find((w) => w.id !== qWalletId);
      setQTransferToId(other?.id ?? "");
    }
  }, [qKind, qWalletId, qTransferToId, activeWallets]);

  useEffect(() => {
    let active = true;
    void loadCachedFxRates().then((cached) => {
      if (!active) return;
      if (cached) setFxRates(cached);
      const now = Math.floor(Date.now() / 1000);
      const stale =
        !cached ||
        !cached.fetchedAt ||
        now - cached.fetchedAt > 3600 ||
        EXPENSE_CURRENCY_OPTIONS.some(({ value }) => !cached.rates?.[value]);
      if (stale) {
        void fetchAndCacheFxRates()
          .then((fresh) => {
            if (active) setFxRates(fresh);
          })
          .catch(() => {});
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const wsNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of workspaces) map.set(w.id, w.name);
    return map;
  }, [workspaces]);

  const walletMap = useMemo(() => {
    const map = new Map<string, ExpenseWallet>();
    for (const w of wallets) map.set(w.id, w);
    return map;
  }, [wallets]);

  const walletBalances = useMemo(
    () => computeWalletBalances(wallets, allEntries, fxRates),
    [wallets, allEntries, fxRates]
  );

  const totalWalletsBalance = useMemo(() => {
    let total = 0;
    for (const w of activeWallets) {
      const sum = walletBalances.get(w.id);
      const nativeBal = sum ? sum.balance : w.initialBalance;
      total += convertLedgerAmount(nativeBal, w.currency, displayCurrency, fxRates);
    }
    return total;
  }, [activeWallets, walletBalances, displayCurrency, fxRates]);

  const scopedEntries = useMemo(() => {
    return allEntries.filter((e) => {
      if (scope === "__personal__" && e.workspaceId !== "") return false;
      if (scope === "workspace" && e.workspaceId !== activeWorkspaceId) return false;
      if (walletFilter !== "all" && e.walletId !== walletFilter && e.transferToWalletId !== walletFilter) {
        return false;
      }
      return true;
    });
  }, [allEntries, scope, activeWorkspaceId, walletFilter]);

  const monthEntries = useMemo(
    () => (month === "all" ? scopedEntries : scopedEntries.filter((e) => e.date.startsWith(month))),
    [scopedEntries, month]
  );

  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthEntries.filter((e) => {
      if (kindFilter !== "all" && e.kind !== kindFilter) return false;
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (q) {
        const wName = walletMap.get(e.walletId)?.name ?? "";
        const toName = e.transferToWalletId ? walletMap.get(e.transferToWalletId)?.name ?? "" : "";
        const hay = `${e.title} ${e.vendor} ${e.category} ${wName} ${toName} ${e.note} ${e.tags.join(" ")} ${e.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthEntries, kindFilter, categoryFilter, search, walletMap]);

  const getEffectiveBudget = useCallback(
    (categoryKey: string): number | null => {
      const exact = budgets.find(
        (b) => b.scope === resolvedScopeKey && b.month === month && b.category === categoryKey
      );
      const fallback = budgets.find(
        (b) => b.scope === resolvedScopeKey && b.month === "default" && b.category === categoryKey
      );
      const match = exact ?? fallback;
      if (!match) return null;
      return convertLedgerAmount(match.amount, match.currency, displayCurrency, fxRates);
    },
    [budgets, resolvedScopeKey, month, displayCurrency, fxRates]
  );

  const { totalIncome, totalExpense, netBalance, categoryStats, monthlyTrend } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    const catTotals = new Map<string, number>();
    for (const e of monthEntries) {
      if (e.kind === "transfer") continue;
      const norm = convertLedgerAmount(e.amount, e.currency, displayCurrency, fxRates);
      if (e.kind === "income") {
        inc += norm;
      } else {
        exp += norm;
        catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + norm);
      }
    }
    const cats = Array.from(catTotals.entries())
      .map(([name, value]) => ({
        name,
        value,
        sharePct: exp > 0 ? Math.round((value / exp) * 100) : 0,
        budget: getEffectiveBudget(name),
      }))
      .sort((a, b) => b.value - a.value);

    const anchor = month === "all" ? getCurrentMonth(city) : month;
    const months6: string[] = [];
    for (let i = 5; i >= 0; i--) months6.push(shiftMonth(anchor, -i));
    const trend = months6.map((ym) => {
      let mInc = 0;
      let mExp = 0;
      for (const e of scopedEntries) {
        if (e.kind === "transfer" || !e.date.startsWith(ym)) continue;
        const norm = convertLedgerAmount(e.amount, e.currency, displayCurrency, fxRates);
        if (e.kind === "income") mInc += norm;
        else mExp += norm;
      }
      return { ym, label: ym.slice(5), income: mInc, expense: mExp };
    });

    return { totalIncome: inc, totalExpense: exp, netBalance: inc - exp, categoryStats: cats, monthlyTrend: trend };
  }, [monthEntries, scopedEntries, month, city, displayCurrency, fxRates, getEffectiveBudget]);

  const totalBudget = getEffectiveBudget("__total__");
  const totalBudgetPct =
    totalBudget && totalBudget > 0 ? Math.round((totalExpense / totalBudget) * 100) : null;
  const maxTrend = Math.max(1, ...monthlyTrend.flatMap((m) => [m.income, m.expense]));

  const handleSaveEntry = async (input: ExpenseInput, editingId?: string) => {
    if (editingId) {
      await updateExpense(editingId, input);
      showToast("Entry updated");
    } else {
      await createExpense(input);
      showToast("Transaction logged");
    }
    await reloadAll();
  };

  const cycleQuickKind = () => {
    const order: ExpenseKind[] = ["expense", "income", "transfer"];
    const next = order[(order.indexOf(qKind) + 1) % order.length];
    setQKind(next);
    if (next === "income") setQCategory(INCOME_CATEGORIES[0]);
    else if (next === "expense") setQCategory(EXPENSE_CATEGORIES[0]);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(qAmount);
    if (!qWalletId) {
      showToast("Add or select a wallet first");
      setWalletModalOpen(true);
      return;
    }
    if (qKind === "transfer" && (!qTransferToId || qTransferToId === qWalletId)) {
      showToast("Select a different destination wallet");
      return;
    }
    const effectiveTitle =
      qTitle.trim() ||
      (qKind === "transfer"
        ? `${walletMap.get(qWalletId)?.name ?? "Wallet"} → ${walletMap.get(qTransferToId)?.name ?? "Wallet"}`
        : "");
    if (!effectiveTitle || !Number.isFinite(numeric) || numeric <= 0) return;

    await createExpense({
      workspaceId: scope === "workspace" ? activeWorkspaceId : "",
      walletId: qWalletId,
      transferToWalletId: qKind === "transfer" ? qTransferToId : "",
      kind: qKind,
      amount: numeric,
      currency: qCurrency,
      category: qKind === "transfer" ? "Transfer" : qCategory,
      title: effectiveTitle,
      paymentMethod: walletMap.get(qWalletId)?.name ?? "Wallet",
      date:
        month !== "all" && !new Date().toISOString().startsWith(month)
          ? `${month}-01`
          : new Date().toISOString().slice(0, 10),
    });
    setQTitle("");
    setQAmount("");
    showToast(qKind === "transfer" ? "Transfer logged" : "Logged");
    await reloadAll();
  };

  const handleExportCsv = async () => {
    const csv = serializeExpensesToCsv(visibleEntries, wallets);
    const defaultName = `aterves-ledger-${month}.csv`;
    if (sdk.runtime.isTauri()) {
      try {
        const saved = await saveExpensesCsvWithDialog(defaultName, csv);
        if (saved) showToast(`Exported ${visibleEntries.length} rows`);
      } catch (err) {
        console.error("CSV export failed:", err);
      }
      return;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${visibleEntries.length} rows`);
  };

  const handleImportCsv = async () => {
    const defaultWid = (walletFilter !== "all" ? walletFilter : activeWallets[0]?.id) ?? "";
    if (!defaultWid) {
      showToast("Create a wallet before importing CSV");
      setWalletModalOpen(true);
      return;
    }
    if (sdk.runtime.isTauri()) {
      try {
        const text = await openExpensesCsvWithDialog();
        if (text) {
          const parsed = parseExpensesFromCsv(
            text,
            wallets,
            defaultWid,
            scope === "workspace" ? activeWorkspaceId : "",
            displayCurrency
          );
          if (parsed.length === 0) {
            showToast("No valid rows found in CSV");
            return;
          }
          const count = await bulkImportExpenses(parsed);
          showToast(`Imported ${count} transactions`);
          await reloadAll();
        }
      } catch (err) {
        console.error("CSV import failed:", err);
      }
      return;
    }
    csvFileInputRef.current?.click();
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <input
        ref={csvFileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const defaultWid = (walletFilter !== "all" ? walletFilter : activeWallets[0]?.id) ?? "";
          if (!file || !defaultWid) return;
          void file.text().then(async (txt) => {
            const parsed = parseExpensesFromCsv(
              txt,
              wallets,
              defaultWid,
              scope === "workspace" ? activeWorkspaceId : "",
              displayCurrency
            );
            const count = await bulkImportExpenses(parsed);
            showToast(`Imported ${count} transactions`);
            await reloadAll();
          });
          e.target.value = "";
        }}
      />

      {/* Top Bar */}
      <div
        className="h-12 shrink-0 px-5 border-b flex items-center justify-between gap-3 overflow-x-auto"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <Wallet className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[14px] font-light tracking-[0.02em]" style={{ color: "var(--ink-primary)" }}>
            {t.expensesTitle || "Expense Ledger"}
          </span>
          {bilingual && (
            <span className="font-jp-display text-[11px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              出納帳
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[9.5px]" style={{ borderColor: "var(--rule)" }}>
            {(
              [
                { id: "all", label: "ALL" },
                { id: "__personal__", label: "PERSONAL" },
                { id: "workspace", label: "WORKSPACE" },
              ] as const
            ).map((opt, idx) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`h-7 px-2 cursor-pointer ${idx > 0 ? "border-l" : ""}`}
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: scope === opt.id ? "var(--bg-active)" : "transparent",
                  color: scope === opt.id ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center border rounded-[2px] font-mono-tech text-[10px]" style={{ borderColor: "var(--rule)" }}>
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth(city) : shiftMonth(m, -1)))}
              className="w-6 h-7 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth(city) : "all"))}
              className="h-7 px-2 hover:bg-[var(--bg-hover)] cursor-pointer min-w-[78px]"
              style={{ color: "var(--ink-primary)" }}
              title="Click to toggle All Time / Current Month"
            >
              {formatMonthLabel(month, locale, city)}
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth(city) : shiftMonth(m, 1)))}
              className="w-6 h-7 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          <div
            className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[9.5px]"
            style={{ borderColor: "var(--rule)" }}
            title="Latest exchange rates against USD"
          >
            {EXPENSE_CURRENCY_OPTIONS.map(({ value: cur }, idx) => (
              <button
                key={cur}
                type="button"
                onClick={() => handleCurrencyChange(cur)}
                className={`h-7 px-2 cursor-pointer ${idx > 0 ? "border-l" : ""}`}
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: displayCurrency === cur ? "var(--accent-soft)" : "transparent",
                  color: displayCurrency === cur ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {cur}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="h-7 px-2.5 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            <Wallet className="w-3 h-3" />
            <span>WALLETS ({activeWallets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="h-7 px-2.5 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            <Sliders className="w-3 h-3" />
            <span>BUDGETS</span>
          </button>

          <button
            type="button"
            onClick={() => void handleImportCsv()}
            className="w-7 h-7 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title="Import CSV"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="w-7 h-7 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title="Export CSV"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setFormOpen(true);
            }}
            className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.8]" />
            <span>LOG ENTRY</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="max-w-[1160px] mx-auto space-y-5">
          <WalletsStrip
            activeWallets={activeWallets}
            walletMap={walletMap}
            walletBalances={walletBalances}
            walletFilter={walletFilter}
            totalWalletsBalance={totalWalletsBalance}
            displayCurrency={displayCurrency}
            fxRates={fxRates}
            onSelectWallet={(id) => setWalletFilter((prev) => (prev === id ? "all" : id))}
            onClearFilter={() => setWalletFilter("all")}
            onAddWallet={() => setWalletModalOpen(true)}
          />

          <ExpensesAnalytics
            monthEntries={monthEntries}
            month={month}
            locale={locale}
            city={city}
            displayCurrency={displayCurrency}
            totalIncome={totalIncome}
            totalExpense={totalExpense}
            netBalance={netBalance}
            totalBudget={totalBudget}
            totalBudgetPct={totalBudgetPct}
            categoryStats={categoryStats}
            categoryFilter={categoryFilter}
            monthlyTrend={monthlyTrend}
            maxTrend={maxTrend}
            onEditBudget={() => setBudgetModalOpen(true)}
            onToggleCategory={(name) => setCategoryFilter((prev) => (prev === name ? "all" : name))}
            onSelectMonth={setMonth}
          />

          <QuickAddBar
            activeWallets={activeWallets}
            qKind={qKind}
            qWalletId={qWalletId}
            qTransferToId={qTransferToId}
            qTitle={qTitle}
            qAmount={qAmount}
            qCurrency={qCurrency}
            qCategory={qCategory}
            onCycleKind={cycleQuickKind}
            onWalletChange={(nextId) => {
              setQWalletId(nextId);
              const w = activeWallets.find((it) => it.id === nextId);
              if (w && sdk.regional.isCurrencyPreference(w.currency)) setQCurrency(w.currency);
            }}
            onTransferToChange={setQTransferToId}
            onTitleChange={setQTitle}
            onAmountChange={setQAmount}
            onCurrencyChange={setQCurrency}
            onCategoryChange={setQCategory}
            onSubmit={(e) => void handleQuickAdd(e)}
          />

          <LedgerTable
            visibleEntries={visibleEntries}
            wallets={wallets}
            walletMap={walletMap}
            wsNameMap={wsNameMap}
            search={search}
            walletFilter={walletFilter}
            kindFilter={kindFilter}
            categoryFilter={categoryFilter}
            displayCurrency={displayCurrency}
            fxRates={fxRates}
            locale={locale}
            dateFormat={dateFormat}
            onSearchChange={setSearch}
            onWalletFilterChange={setWalletFilter}
            onKindFilterChange={setKindFilter}
            onCategoryFilterChange={setCategoryFilter}
            onOpenReceiptPath={onOpenReceiptPath}
            onEditEntry={(entry) => {
              setEditingEntry(entry);
              setFormOpen(true);
            }}
            onDeleteEntry={(id) =>
              void deleteExpense(id).then(() => {
                showToast("Deleted");
                return reloadAll();
              })
            }
          />
        </div>
      </div>

      {formOpen && (
        <ExpenseFormModal
          t={t}
          workspaces={workspaces}
          wallets={wallets}
          defaultWorkspaceId={scope === "workspace" ? activeWorkspaceId : ""}
          defaultWalletId={walletFilter !== "all" ? walletFilter : qWalletId}
          defaultCurrency={displayCurrency}
          initialEntry={editingEntry}
          onClose={() => {
            setFormOpen(false);
            setEditingEntry(null);
          }}
          onCreateWallet={async (input) => {
            const created = await createExpenseWallet(input);
            await reloadAll();
            showToast(`Wallet "${created.name}" added`);
            return created;
          }}
          onSave={handleSaveEntry}
        />
      )}

      {walletModalOpen && (
        <WalletManagerModal
          wallets={wallets}
          balances={walletBalances}
          defaultCurrency={displayCurrency}
          onClose={() => setWalletModalOpen(false)}
          onCreate={async (input) => {
            await createExpenseWallet(input);
            showToast(`Wallet "${input.name}" created`);
            await reloadAll();
          }}
          onUpdate={async (id, input) => {
            await updateExpenseWallet(id, input);
            showToast("Wallet updated");
            await reloadAll();
          }}
          onDelete={async (id) => {
            await deleteExpenseWallet(id);
            if (walletFilter === id) setWalletFilter("all");
            showToast("Wallet deleted");
            await reloadAll();
          }}
        />
      )}

      {budgetModalOpen && (
        <BudgetModal
          scope={resolvedScopeKey}
          month={month}
          displayCurrency={displayCurrency}
          budgets={budgets}
          onClose={() => setBudgetModalOpen(false)}
          onSaveBudget={async (input) => {
            await upsertExpenseBudget(input);
            showToast("Budget saved");
            await reloadAll();
          }}
          onDeleteBudget={async (id) => {
            await deleteExpenseBudget(id);
            showToast("Budget removed");
            await reloadAll();
          }}
        />
      )}
    </div>
  );
}
