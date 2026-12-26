import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import {
  getAtervesSdk,
  type ModuleRuntimeContext,
  type WorkspaceItem,
} from "@aterves/plugin-sdk";
import {
  computeWalletBalances,
  convertLedgerAmount,
  createExpense,
  createExpenseWallet,
  DEFAULT_FX_RATES,
  formatLedgerMoney,
  hydrateExpenseDisplayCurrency,
  listExpenses,
  listExpenseWallets,
  loadCachedFxRates,
  loadExpenseDisplayCurrency,
  rewriteMovedReceiptPath,
  saveExpenseDisplayCurrency,
  type ExpenseWallet,
} from "./api";
import { ExpenseFormModal } from "./ExpenseModal";
import { ExpensesPane } from "./ExpensesPane";

const PLUGIN_ID = "aterves.expenses";
const sdk = getAtervesSdk();

export const LOG_RECEIPT_EXPENSE_MODAL_ID = "aterves.expenses:log-receipt";

let unsubFileMoved: (() => void) | null = null;
let unsubCurrencyChanged: (() => void) | null = null;

function bindEvents() {
  if (!unsubFileMoved) {
    unsubFileMoved = sdk.events.on("workspace:file-moved", (payload) => {
      const p = payload as
        | {
            oldWorkspaceId: string;
            newWorkspaceId?: string;
            oldRelPath: string;
            newRelPath: string;
            oldAbsPath: string;
            newAbsPath: string;
          }
        | undefined;
      if (!p?.oldRelPath) return;
      void rewriteMovedReceiptPath(p).catch(() => {});
    });
  }
  if (!unsubCurrencyChanged) {
    unsubCurrencyChanged = sdk.events.on("aterves:currency-changed", (payload) => {
      if (typeof payload === "string" && sdk.regional.isCurrencyPreference(payload)) {
        saveExpenseDisplayCurrency(payload);
      }
    });
  }
}

bindEvents();

function LogReceiptModalHost({
  ctx,
  item,
}: {
  ctx: ModuleRuntimeContext;
  item: WorkspaceItem;
}) {
  const [wallets, setWallets] = useState<ExpenseWallet[]>([]);

  useEffect(() => {
    void listExpenseWallets().then(setWallets).catch(console.error);
  }, []);

  const cleanTitle = item.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");

  return (
    <ExpenseFormModal
      t={ctx.t}
      workspaces={ctx.workspaces}
      wallets={wallets}
      defaultWorkspaceId={ctx.activeWorkspace?.id ?? ""}
      defaultCurrency={ctx.currency ?? loadExpenseDisplayCurrency()}
      prefillReceipt={{
        path: item.path,
        workspaceId: ctx.activeWorkspace?.id ?? "",
        title: cleanTitle,
      }}
      onClose={ctx.closeModal}
      onCreateWallet={async (input) => {
        const created = await createExpenseWallet(input);
        setWallets((prev) => [...prev, created]);
        return created;
      }}
      onSave={async (input) => {
        await createExpense(input);
      }}
    />
  );
}

function HomeExpensesWidget({
  openPluginTab,
}: {
  openPluginTab: (pluginId: string, state?: unknown) => void;
}) {
  const [summary, setSummary] = useState<{
    walletCount: number;
    totalLiquid: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [wallets, entries, fx, cur] = await Promise.all([
          listExpenseWallets(),
          listExpenses("all", "all"),
          loadCachedFxRates(),
          hydrateExpenseDisplayCurrency(),
        ]);
        if (!active) return;
        const rates = fx ?? DEFAULT_FX_RATES;
        const activeWallets = wallets.filter((w) => !w.archived);
        const balances = computeWalletBalances(wallets, entries, rates);
        let total = 0;
        for (const w of activeWallets) {
          const bal = balances.get(w.id)?.balance ?? w.initialBalance;
          total += convertLedgerAmount(bal, w.currency, cur, rates);
        }
        setSummary({
          walletCount: activeWallets.length,
          totalLiquid: formatLedgerMoney(total, cur),
        });
      } catch {
        if (active) setSummary(null);
      }
    };
    void load();
    const unsub = sdk.events.on("expenses:changed", () => void load());
    return () => {
      active = false;
      unsub();
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => openPluginTab(PLUGIN_ID)}
      className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Wallet
          className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
          style={{ color: "var(--accent)" }}
        />
        <div className="min-w-0">
          <div className="aterves-title text-[12px] truncate" style={{ color: "var(--ink-primary)" }}>
            Expense Ledger
          </div>
          <div className="font-mono-tech text-[9.5px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
            {summary && summary.walletCount > 0
              ? `${summary.totalLiquid} Â· ${summary.walletCount} WALLET${summary.walletCount === 1 ? "" : "S"}`
              : "WALLETS Â· BUDGETS Â· FX"}
          </div>
        </div>
      </div>
      <kbd
        className="font-mono-tech text-[9.5px] px-1.5 py-0.5 border"
        style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
      >
        Alt+E
      </kbd>
    </button>
  );
}

export default sdk.definePlugin({
  id: PLUGIN_ID,
  code: "PLG.20",
  apiVersion: 1,
  order: 20,
  category: "studio",
  name: "Expense Ledger",
  jpName: "å‡ºç´å¸³",
  enabled: true,
  tab: {
    title: "Expense Ledger",
    jpTitle: "å‡ºç´å¸³",
    titleKey: "expensesTitle",
    icon: "wallet",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Expense Ledger",
    jpLabel: "å‡ºç´å¸³",
    labelKey: "expensesTitle",
    icon: "wallet",
    order: 30,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <ExpensesPane
        t={ctx.t}
        bilingual={ctx.bilingual}
        workspaces={ctx.workspaces}
        activeWorkspaceId={ctx.activeWorkspace.id}
        onOpenReceiptPath={(p, wsId) => ctx.openFilePath?.(p, wsId)}
        locale={ctx.locale}
        city={ctx.city ?? "jakarta"}
        currency={ctx.currency}
        dateFormat={ctx.dateFormat ?? "system"}
      />
    ) : null,
  paletteCommands: (ctx) => [
    {
      id: "open-expenses",
      section: "navigation",
      label: ctx.t.expensesTitle || "Expense Ledger",
      subLabel: ctx.bilingual ? "å‡ºç´å¸³" : undefined,
      keywords: ["expense", "ledger", "wallet", "budget", "finance", "money", "å‡ºç´å¸³"],
      shortcut: "Alt+E",
      icon: "wallet",
      run: () => ctx.openPluginTab(PLUGIN_ID),
    },
  ],
  shortcutDocs: [
    { keys: "Alt + E", action: "Expense Ledger", category: "studio" },
  ],
  homeWidgets: [
    {
      id: "expenses-summary",
      title: "Expense Ledger",
      order: 30,
      render: ({ openPluginTab }) => <HomeExpensesWidget openPluginTab={openPluginTab} />,
    },
  ],
  searchProvider: async (query, { activeWorkspaceId, scopeAll }) => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const [entries, wallets] = await Promise.all([
      listExpenses(scopeAll ? "all" : activeWorkspaceId, "all"),
      listExpenseWallets(),
    ]);
    const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
    const hits = [];

    for (const e of entries) {
      const wName = walletMap.get(e.walletId) ?? "";
      const hay = `${e.title} ${e.vendor} ${e.category} ${wName} ${e.note} ${e.tags.join(" ")} ${e.date}`.toLowerCase();
      if (!tokens.every((tok) => hay.includes(tok))) continue;
      const score = e.title.toLowerCase().includes(q) ? 105 : 55;
      hits.push({
        id: e.id,
        pluginId: PLUGIN_ID,
        kindLabel: "Ledger",
        title: e.title,
        subtitle: `${e.date} Â· ${e.category} Â· ${formatLedgerMoney(e.amount, e.currency)}`,
        snippet: [e.vendor, wName, e.note].filter(Boolean).join(" Â· ").slice(0, 120),
        score,
        tags: e.tags,
      });
    }

    for (const w of wallets) {
      const hay = `${w.name} ${w.walletType} ${w.currency} ${w.note}`.toLowerCase();
      if (!tokens.every((tok) => hay.includes(tok))) continue;
      hits.push({
        id: `wallet:${w.id}`,
        pluginId: PLUGIN_ID,
        kindLabel: "Wallet",
        title: w.name,
        subtitle: `${w.walletType.toUpperCase()} Â· ${w.currency}`,
        snippet: w.note.slice(0, 120),
        score: w.name.toLowerCase().includes(q) ? 95 : 50,
      });
    }

    return hits.slice(0, 20);
  },
  docs: {
    summary:
      "Studio & personal expense/income ledger with custom wallets (Cash, GoPay, Bank, etc.), transfers, multi-currency FX, budgets, charts, receipt linking, and CSV import/export.",
    capabilities: [
      "Create and manage custom wallets (Cash, GoPay, OVO, Bank, Card, Crypto) with live auto-calculated balances",
      "Every income, expense, and wallet-to-wallet transfer updates wallet balances immediately",
      "Live multi-currency FX normalization, monthly budgets, charts, receipt linking, and CSV import/export",
    ],
    shortcuts: ["Alt+E"],
    aiContext:
      "Multi-currency studio & personal expense/income ledger with custom wallets, wallet transfers, live balances, budgets, receipt linking, and CSV import/export.",
  },
  quickActions: [
    {
      id: "open-expenses-ledger",
      moduleId: PLUGIN_ID,
      labelKey: "expensesQuickTitle",
      descriptionKey: "expensesQuickDesc",
      shortcut: "alt+e",
      icon: "wallet",
      order: 27,
    },
  ],
  contextActions: [
    {
      id: "log-as-expense-receipt",
      moduleId: PLUGIN_ID,
      label: "Attach to New Expense...",
      target: "item",
      extensions: ["png", "jpg", "jpeg", "webp", "pdf", "txt", "csv"],
      secondary: true,
      group: "metadata",
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-expenses-ledger") {
      ctx.openPluginTab(PLUGIN_ID);
    }
  },
  onAction: (action, item, ctx) => {
    if (action.id === "log-as-expense-receipt" && item) {
      ctx.openModal(LOG_RECEIPT_EXPENSE_MODAL_ID, item);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      !inInput &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !ctx.activeModal &&
      (e.code === "KeyE" || e.key.toLowerCase() === "e")
    ) {
      e.preventDefault();
      ctx.openPluginTab(PLUGIN_ID);
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== LOG_RECEIPT_EXPENSE_MODAL_ID) return null;
    const item = ctx.activeModal.payload as WorkspaceItem | undefined;
    if (!item) return null;
    return <LogReceiptModalHost ctx={ctx} item={item} />;
  },
  onActivate: (ctx) => {
    bindEvents();
    void hydrateExpenseDisplayCurrency(ctx?.currency);
  },
  onDeactivate: () => {
    unsubFileMoved?.();
    unsubFileMoved = null;
    unsubCurrencyChanged?.();
    unsubCurrencyChanged = null;
  },
});
