import { useRef, type ChangeEvent } from "react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  bulkImportExpenses,
  openExpensesCsvWithDialog,
  parseExpensesFromCsv,
  saveExpensesCsvWithDialog,
  serializeExpensesToCsv,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseWallet,
} from "./api";

const sdk = getAtervesSdk();

interface UseExpensesCsvOptions {
  visibleEntries: ExpenseEntry[];
  wallets: ExpenseWallet[];
  activeWallets: ExpenseWallet[];
  walletFilter: string;
  month: string;
  scope: "all" | "__personal__" | "workspace";
  activeWorkspaceId: string;
  displayCurrency: ExpenseCurrency;
  showToast: (msg: string) => void;
  onOpenWalletModal: () => void;
  onReload: () => Promise<void>;
}

export function useExpensesCsv({
  visibleEntries,
  wallets,
  activeWallets,
  walletFilter,
  month,
  scope,
  activeWorkspaceId,
  displayCurrency,
  showToast,
  onOpenWalletModal,
  onReload,
}: UseExpensesCsvOptions) {
  const csvFileInputRef = useRef<HTMLInputElement>(null);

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
      onOpenWalletModal();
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
          await onReload();
        }
      } catch (err) {
        console.error("CSV import failed:", err);
      }
      return;
    }
    csvFileInputRef.current?.click();
  };

  const handleCsvFileChange = (e: ChangeEvent<HTMLInputElement>) => {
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
      await onReload();
    });
    e.target.value = "";
  };

  return {
    csvFileInputRef,
    handleExportCsv,
    handleImportCsv,
    handleCsvFileChange,
  };
}
