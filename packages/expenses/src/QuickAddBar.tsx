import { ArrowRight } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCY_OPTIONS,
  INCOME_CATEGORIES,
  type ExpenseCurrency,
  type ExpenseKind,
  type ExpenseWallet,
} from "./api";

const sdk = getAtervesSdk();
const { Dropdown } = sdk.ui;

interface QuickAddBarProps {
  activeWallets: ExpenseWallet[];
  qKind: ExpenseKind;
  qWalletId: string;
  qTransferToId: string;
  qTitle: string;
  qAmount: string;
  qCurrency: ExpenseCurrency;
  qCategory: string;
  onCycleKind: () => void;
  onWalletChange: (walletId: string) => void;
  onTransferToChange: (walletId: string) => void;
  onTitleChange: (title: string) => void;
  onAmountChange: (amount: string) => void;
  onCurrencyChange: (currency: ExpenseCurrency) => void;
  onCategoryChange: (category: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function QuickAddBar({
  activeWallets,
  qKind,
  qWalletId,
  qTransferToId,
  qTitle,
  qAmount,
  qCurrency,
  qCategory,
  onCycleKind,
  onWalletChange,
  onTransferToChange,
  onTitleChange,
  onAmountChange,
  onCurrencyChange,
  onCategoryChange,
  onSubmit,
}: QuickAddBarProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="border rounded-[3px] p-2.5 flex flex-wrap items-center gap-2"
      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule-strong)" }}
    >
      <button
        type="button"
        onClick={onCycleKind}
        className="h-8 px-2.5 border rounded-[2px] font-mono-tech text-[10px] cursor-pointer shrink-0 min-w-[94px]"
        style={{
          borderColor: qKind === "expense" ? "var(--accent)" : "var(--rule-strong)",
          color: qKind === "expense" ? "var(--accent)" : "var(--ink-primary)",
        }}
        title="Click to switch: Expense / Income / Transfer"
      >
        {qKind === "expense"
          ? "− EXPENSE"
          : qKind === "income"
          ? "+ INCOME"
          : "⇄ TRANSFER"}
      </button>

      <Dropdown
        variant="field"
        fullWidth={false}
        size="md"
        value={qWalletId}
        invalid={!qWalletId}
        placeholder="No Wallet"
        title="Wallet"
        className="max-w-[160px]"
        options={activeWallets.map((w) => ({
          value: w.id,
          label: `${w.name} (${w.currency})`,
        }))}
        onChange={onWalletChange}
      />

      {qKind === "transfer" && (
        <>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
          <Dropdown
            variant="field"
            fullWidth={false}
            size="md"
            value={qTransferToId}
            placeholder="Destination…"
            title="Destination Wallet"
            className="max-w-[160px]"
            options={activeWallets
              .filter((w) => w.id !== qWalletId)
              .map((w) => ({
                value: w.id,
                label: `${w.name} (${w.currency})`,
              }))}
            onChange={onTransferToChange}
          />
        </>
      )}

      <input
        value={qTitle}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder={
          qKind === "transfer"
            ? "Transfer note (optional)…"
            : "Quick log title (e.g. Coffee, Top-up, Client Payment)…"
        }
        className="flex-1 min-w-[160px] h-8 px-2.5 border rounded-[2px] bg-transparent text-[12px] outline-none"
        style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
      />

      <input
        type="number"
        step="any"
        min="0"
        value={qAmount}
        onChange={(e) => onAmountChange(e.target.value)}
        placeholder="Amount"
        className="w-[106px] h-8 px-2.5 border rounded-[2px] bg-transparent font-mono-tech text-[12px] text-right outline-none"
        style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
      />

      <Dropdown
        variant="field"
        fullWidth={false}
        size="md"
        mono
        value={qCurrency}
        options={EXPENSE_CURRENCY_OPTIONS}
        onChange={(v) => onCurrencyChange(v as ExpenseCurrency)}
        ariaLabel="Quick add currency"
      />

      {qKind !== "transfer" && (
        <Dropdown
          variant="field"
          fullWidth={false}
          size="md"
          value={qCategory}
          className="max-w-[156px]"
          options={(qKind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => ({
            value: c,
            label: c,
          }))}
          onChange={onCategoryChange}
          ariaLabel="Quick add category"
        />
      )}

      <button
        type="submit"
        className="h-8 px-3 rounded-[2px] font-mono-tech text-[10px] cursor-pointer shrink-0"
        style={{
          backgroundColor: "var(--accent)",
          color: "var(--accent-ink)",
        }}
      >
        ADD
      </button>
    </form>
  );
}
