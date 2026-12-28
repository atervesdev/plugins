import {
  ArrowRightLeft,
  Edit3,
  Paperclip,
  Receipt,
  Repeat,
  Search,
  Trash2,
} from "lucide-react";
import {
  getAtervesSdk,
  type DateFormatPreference,
  type Locale,
} from "@aterves/plugin-sdk";
import {
  convertLedgerAmount,
  EXPENSE_CATEGORIES,
  formatLedgerMoney,
  INCOME_CATEGORIES,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseKind,
  type ExpenseWallet,
  type FxRates,
} from "./api";
import { formatEntryDate } from "./dateUtils";
import { WalletTypeIcon } from "./WalletTypeIcon";

const sdk = getAtervesSdk();
const { Dropdown } = sdk.ui;

interface LedgerTableProps {
  visibleEntries: ExpenseEntry[];
  wallets: ExpenseWallet[];
  walletMap: Map<string, ExpenseWallet>;
  wsNameMap: Map<string, string>;
  search: string;
  walletFilter: string;
  kindFilter: "all" | ExpenseKind;
  categoryFilter: string;
  displayCurrency: ExpenseCurrency;
  fxRates: FxRates;
  locale: Locale;
  dateFormat: DateFormatPreference;
  onSearchChange: (val: string) => void;
  onWalletFilterChange: (val: string) => void;
  onKindFilterChange: (val: "all" | ExpenseKind) => void;
  onCategoryFilterChange: (val: string) => void;
  onOpenReceiptPath: (path: string, workspaceId?: string) => void;
  onEditEntry: (entry: ExpenseEntry) => void;
  onDeleteEntry: (id: string) => void;
}

export function LedgerTable({
  visibleEntries,
  wallets,
  walletMap,
  wsNameMap,
  search,
  walletFilter,
  kindFilter,
  categoryFilter,
  displayCurrency,
  fxRates,
  locale,
  dateFormat,
  onSearchChange,
  onWalletFilterChange,
  onKindFilterChange,
  onCategoryFilterChange,
  onOpenReceiptPath,
  onEditEntry,
  onDeleteEntry,
}: LedgerTableProps) {
  return (
    <div
      className="border rounded-[3px] overflow-hidden"
      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
    >
      {/* Table Filter Toolbar */}
      <div
        className="px-3.5 py-2 border-b flex flex-wrap items-center gap-2"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
      >
        <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5" style={{ color: "var(--ink-faint)" }} />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter title, wallet, vendor, tag, note…"
            className="flex-1 bg-transparent text-[11.5px] outline-none"
            style={{ color: "var(--ink-primary)" }}
          />
        </div>

        <Dropdown
          size="sm"
          align="right"
          value={walletFilter}
          activeHighlight={walletFilter !== "all"}
          options={[
            { value: "all", label: "All Wallets" },
            ...wallets.map((w) => ({
              value: w.id,
              label: `${w.name} (${w.currency})`,
            })),
          ]}
          onChange={onWalletFilterChange}
          ariaLabel="Filter by wallet"
        />

        <Dropdown
          size="sm"
          align="right"
          value={kindFilter}
          activeHighlight={kindFilter !== "all"}
          options={[
            { value: "all", label: "All Types" },
            { value: "expense", label: "Expenses Only" },
            { value: "income", label: "Income Only" },
            { value: "transfer", label: "Transfers Only" },
          ]}
          onChange={(v) => onKindFilterChange(v as "all" | ExpenseKind)}
          ariaLabel="Filter by type"
        />

        <Dropdown
          size="sm"
          align="right"
          value={categoryFilter}
          activeHighlight={categoryFilter !== "all"}
          options={[
            { value: "all", label: "All Categories" },
            ...[...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, "Transfer"].map((c) => ({
              value: c,
              label: c,
            })),
          ]}
          onChange={onCategoryFilterChange}
          ariaLabel="Filter by category"
        />

        <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
          {visibleEntries.length} ROWS
        </span>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="py-12 text-center space-y-1.5">
          <Receipt className="w-5 h-5 mx-auto stroke-[1.2]" style={{ color: "var(--ink-faint)" }} />
          <div className="text-[12.5px] font-light" style={{ color: "var(--ink-muted)" }}>
            No ledger entries match the current view.
          </div>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
          {visibleEntries.map((entry) => {
            const srcWallet = walletMap.get(entry.walletId);
            const dstWallet = entry.transferToWalletId
              ? walletMap.get(entry.transferToWalletId)
              : undefined;
            const normalized = convertLedgerAmount(
              entry.amount,
              entry.currency,
              displayCurrency,
              fxRates
            );
            const showConverted = entry.currency.toUpperCase() !== displayCurrency;

            return (
              <div
                key={entry.id}
                className="px-3.5 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] group"
              >
                <span
                  className="font-mono-tech text-[10.5px] tabular-nums w-[82px] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {formatEntryDate(entry.date, locale, dateFormat)}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[12.5px] font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                      {entry.title}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 font-mono-tech text-[9px] px-1.5 py-[1px] border rounded-[2px] shrink-0"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-canvas)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {entry.kind === "transfer" ? (
                        <>
                          <ArrowRightLeft className="w-2.5 h-2.5" style={{ color: "var(--accent)" }} />
                          <span>
                            {srcWallet?.name ?? "Wallet"} → {dstWallet?.name ?? "Wallet"}
                          </span>
                        </>
                      ) : (
                        <>
                          <WalletTypeIcon
                            type={srcWallet?.walletType ?? "other"}
                            className="w-2.5 h-2.5"
                          />
                          <span>{srcWallet?.name ?? entry.paymentMethod ?? "Unassigned"}</span>
                        </>
                      )}
                    </span>
                    {entry.vendor && (
                      <span className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                        · {entry.vendor}
                      </span>
                    )}
                    {entry.recurring && entry.recurring !== "none" && (
                      <span
                        className="inline-flex items-center gap-0.5 font-mono-tech text-[8.5px] uppercase px-1 py-[0.5px] border rounded-[2px] shrink-0"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        <Repeat className="w-2.5 h-2.5" />
                        {entry.recurring}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                    <span>{entry.category}</span>
                    <span>
                      · {entry.workspaceId ? wsNameMap.get(entry.workspaceId) || "Workspace" : "Personal"}
                    </span>
                    {entry.tags.map((tg) => (
                      <span
                        key={tg}
                        className="px-1 rounded-[2px]"
                        style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-muted)" }}
                      >
                        #{tg}
                      </span>
                    ))}
                  </div>
                </div>

                {entry.receiptPath && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenReceiptPath(entry.receiptPath, entry.receiptWorkspaceId || undefined)
                    }
                    className="h-6 px-2 border rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-active)] cursor-pointer shrink-0"
                    style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                    title={`Open receipt: ${entry.receiptPath}`}
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>RECEIPT</span>
                  </button>
                )}

                <div className="text-right shrink-0 min-w-[116px]">
                  <div
                    className="font-mono-tech text-[12px] tabular-nums"
                    style={{
                      color:
                        entry.kind === "transfer"
                          ? "var(--ink-secondary)"
                          : entry.kind === "income"
                          ? "var(--ink-primary)"
                          : "var(--accent)",
                    }}
                  >
                    {entry.kind === "transfer"
                      ? "⇄ "
                      : entry.kind === "income"
                      ? "+"
                      : "-"}
                    {formatLedgerMoney(entry.amount, entry.currency)}
                  </div>
                  {showConverted && (
                    <div className="font-mono-tech text-[9.5px] tabular-nums" style={{ color: "var(--ink-faint)" }}>
                      ≈ {formatLedgerMoney(normalized, displayCurrency)}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                    title="Edit"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                    title="Delete"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
