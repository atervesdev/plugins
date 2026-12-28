import { useEffect, useState, type FormEvent } from "react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  createExpense,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type ExpenseCurrency,
  type ExpenseKind,
  type ExpenseWallet,
} from "./api";

const sdk = getAtervesSdk();

interface UseExpensesQuickAddOptions {
  activeWallets: ExpenseWallet[];
  walletMap: Map<string, ExpenseWallet>;
  walletFilter: string;
  displayCurrency: ExpenseCurrency;
  scope: "all" | "__personal__" | "workspace";
  activeWorkspaceId: string;
  month: string;
  showToast: (msg: string) => void;
  onOpenWalletModal: () => void;
  onReload: () => Promise<void>;
}

export function useExpensesQuickAdd({
  activeWallets,
  walletMap,
  walletFilter,
  displayCurrency,
  scope,
  activeWorkspaceId,
  month,
  showToast,
  onOpenWalletModal,
  onReload,
}: UseExpensesQuickAddOptions) {
  const [qKind, setQKind] = useState<ExpenseKind>("expense");
  const [qWalletId, setQWalletId] = useState<string>("");
  const [qTransferToId, setQTransferToId] = useState<string>("");
  const [qTitle, setQTitle] = useState("");
  const [qAmount, setQAmount] = useState("");
  const [qCurrency, setQCurrency] = useState<ExpenseCurrency>(displayCurrency);
  const [qCategory, setQCategory] = useState<string>(EXPENSE_CATEGORIES[0]);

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

  const cycleQuickKind = () => {
    const order: ExpenseKind[] = ["expense", "income", "transfer"];
    const next = order[(order.indexOf(qKind) + 1) % order.length];
    setQKind(next);
    if (next === "income") setQCategory(INCOME_CATEGORIES[0]);
    else if (next === "expense") setQCategory(EXPENSE_CATEGORIES[0]);
  };

  const handleWalletChange = (nextId: string) => {
    setQWalletId(nextId);
    const w = activeWallets.find((it) => it.id === nextId);
    if (w && sdk.regional.isCurrencyPreference(w.currency)) setQCurrency(w.currency);
  };

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(qAmount);
    if (!qWalletId) {
      showToast("Add or select a wallet first");
      onOpenWalletModal();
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
    await onReload();
  };

  return {
    qKind,
    qWalletId,
    qTransferToId,
    qTitle,
    qAmount,
    qCurrency,
    qCategory,
    setQTransferToId,
    setQTitle,
    setQAmount,
    setQCurrency,
    setQCategory,
    cycleQuickKind,
    handleWalletChange,
    handleQuickAdd,
  };
}
