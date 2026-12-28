import { useState } from "react";
import { ArrowRightLeft, Paperclip, X } from "lucide-react";
import { getAtervesSdk, type Dictionary, type WorkspaceEntry } from "@aterves/plugin-sdk";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCY_OPTIONS,
  INCOME_CATEGORIES,
  WALLET_TYPES,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseInput,
  type ExpenseKind,
  type ExpenseWallet,
  type WalletInput,
  type WalletType,
} from "./api";

const sdk = getAtervesSdk();
const { Button, Dropdown, Input, Modal } = sdk.ui;

interface ExpenseFormModalProps {
  t: Dictionary;
  workspaces: WorkspaceEntry[];
  wallets: ExpenseWallet[];
  defaultWorkspaceId?: string;
  defaultWalletId?: string;
  defaultCurrency?: ExpenseCurrency;
  initialEntry?: ExpenseEntry | null;
  prefillReceipt?: { path: string; workspaceId: string; title?: string } | null;
  onClose: () => void;
  onSave: (input: ExpenseInput, editingId?: string) => Promise<void>;
  onCreateWallet?: (input: WalletInput) => Promise<ExpenseWallet>;
}

export function ExpenseFormModal({
  t,
  workspaces,
  wallets,
  defaultWorkspaceId = "",
  defaultWalletId = "",
  defaultCurrency = "IDR",
  initialEntry,
  prefillReceipt,
  onClose,
  onSave,
  onCreateWallet,
}: ExpenseFormModalProps) {
  const activeWallets = wallets.filter((w) => !w.archived || w.id === initialEntry?.walletId);
  const fallbackWallet = activeWallets[0] ?? wallets[0];

  const initialWalletId =
    initialEntry?.walletId || defaultWalletId || fallbackWallet?.id || "";
  const initialWalletObj = wallets.find((w) => w.id === initialWalletId);

  const today = new Date().toISOString().slice(0, 10);
  const [kind, setKind] = useState<ExpenseKind>(initialEntry?.kind ?? "expense");
  const [walletId, setWalletId] = useState(initialWalletId);
  const [transferToWalletId, setTransferToWalletId] = useState(
    initialEntry?.transferToWalletId ||
      activeWallets.find((w) => w.id !== initialWalletId)?.id ||
      ""
  );
  const [title, setTitle] = useState(
    initialEntry?.title ?? prefillReceipt?.title ?? ""
  );
  const [amount, setAmount] = useState(
    initialEntry ? String(initialEntry.amount) : ""
  );
  const [currency, setCurrency] = useState(
    initialEntry?.currency ?? initialWalletObj?.currency ?? defaultCurrency
  );
  const [category, setCategory] = useState(
    initialEntry?.category ??
      (kind === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
  );
  const [vendor, setVendor] = useState(initialEntry?.vendor ?? "");
  const [date, setDate] = useState(initialEntry?.date ?? today);
  const [workspaceId, setWorkspaceId] = useState(
    initialEntry?.workspaceId ?? prefillReceipt?.workspaceId ?? defaultWorkspaceId
  );
  const [recurring, setRecurring] = useState(initialEntry?.recurring ?? "none");
  const [tagsText, setTagsText] = useState(initialEntry?.tags.join(", ") ?? "");
  const [note, setNote] = useState(initialEntry?.note ?? "");
  const [receiptPath, setReceiptPath] = useState(
    initialEntry?.receiptPath ?? prefillReceipt?.path ?? ""
  );
  const [receiptWorkspaceId, setReceiptWorkspaceId] = useState(
    initialEntry?.receiptWorkspaceId ?? prefillReceipt?.workspaceId ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline quick wallet creation inside the transaction form
  const [addingWallet, setAddingWallet] = useState(false);
  const [newWalName, setNewWalName] = useState("");
  const [newWalType, setNewWalType] = useState<WalletType>("ewallet");
  const [newWalCur, setNewWalCur] = useState<ExpenseCurrency>(defaultCurrency);

  const categories = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleKindChange = (nextKind: ExpenseKind) => {
    setKind(nextKind);
    if (nextKind === "transfer") {
      if (!transferToWalletId || transferToWalletId === walletId) {
        const other = activeWallets.find((w) => w.id !== walletId);
        if (other) setTransferToWalletId(other.id);
      }
      if (!title.trim()) setTitle("Wallet Transfer");
      return;
    }
    const list = nextKind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!(list as readonly string[]).includes(category)) {
      setCategory(list[0]);
    }
  };

  const handleWalletSelect = (nextId: string) => {
    setWalletId(nextId);
    const w = wallets.find((it) => it.id === nextId);
    if (w && !initialEntry) {
      setCurrency(w.currency);
    }
    if (kind === "transfer" && transferToWalletId === nextId) {
      const other = activeWallets.find((it) => it.id !== nextId);
      setTransferToWalletId(other?.id ?? "");
    }
  };

  const handleInlineCreateWallet = async () => {
    if (!onCreateWallet || !newWalName.trim()) return;
    try {
      const created = await onCreateWallet({
        name: newWalName.trim(),
        walletType: newWalType,
        currency: newWalCur,
        initialBalance: 0,
      });
      setWalletId(created.id);
      setCurrency(created.currency);
      setNewWalName("");
      setAddingWallet(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const pickReceiptFile = async () => {
    if (!sdk.runtime.isTauri()) return;
    try {
      const selected = await sdk.dialogs.open({
        multiple: false,
        title: "Attach Receipt / Invoice File",
        filters: [
          { name: "Receipts & Docs", extensions: ["png", "jpg", "jpeg", "webp", "pdf", "txt", "csv"] },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (typeof selected === "string" && selected) {
        setReceiptPath(selected);
        setReceiptWorkspaceId("");
      }
    } catch (err) {
      console.error("Receipt picker failed:", err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!walletId) {
      setError("Please select or create a wallet first.");
      return;
    }
    if (kind === "transfer" && (!transferToWalletId || transferToWalletId === walletId)) {
      setError("Please select a different destination wallet for the transfer.");
      return;
    }
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("Enter a valid positive amount.");
      return;
    }
    const chosenWallet = wallets.find((w) => w.id === walletId);
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          workspaceId,
          walletId,
          transferToWalletId: kind === "transfer" ? transferToWalletId : "",
          kind,
          amount: numeric,
          currency,
          category: kind === "transfer" ? "Transfer" : category,
          title: title.trim(),
          vendor: vendor.trim(),
          date,
          paymentMethod: chosenWallet?.name ?? "Wallet",
          recurring,
          tags: tagsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          note: note.trim(),
          receiptPath: receiptPath.trim(),
          receiptWorkspaceId,
        },
        initialEntry?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initialEntry ? "Edit Ledger Entry" : "Log Transaction"}
      size="xl"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3.5">
        {prefillReceipt?.path && (
          <div
            className="px-3 py-2 rounded-[2px] border text-[11px] flex items-center justify-between gap-2"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--ink-primary)",
            }}
          >
            <span className="truncate">
              Receipt attached:{" "}
              <strong className="font-normal">
                {prefillReceipt.path.split(/[\\/]/).pop() || prefillReceipt.path}
              </strong>
            </span>
          </div>
        )}
        {/* Kind Toggle: Expense / Income / Transfer */}
        <div
          className="grid grid-cols-3 border rounded-[2px] overflow-hidden font-mono-tech text-[10px]"
          style={{ borderColor: "var(--rule-strong)" }}
        >
          <button
            type="button"
            onClick={() => handleKindChange("expense")}
            className="h-8 cursor-pointer transition-colors"
            style={{
              backgroundColor: kind === "expense" ? "var(--accent)" : "transparent",
              color: kind === "expense" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            EXPENSE / 支出
          </button>
          <button
            type="button"
            onClick={() => handleKindChange("income")}
            className="h-8 border-l cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: kind === "income" ? "var(--accent)" : "transparent",
              color: kind === "income" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            INCOME / 収入
          </button>
          <button
            type="button"
            onClick={() => handleKindChange("transfer")}
            className="h-8 border-l cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: kind === "transfer" ? "var(--accent)" : "transparent",
              color: kind === "transfer" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            TRANSFER / 振替
          </button>
        </div>

        {/* Required Wallet Selector Row */}
        <div
          className="p-2.5 border rounded-[2px] space-y-2"
          style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
        >
          <div className="flex items-center justify-between">
            <label className="font-mono-tech text-[9.5px] tracking-[0.12em]" style={{ color: "var(--ink-faint)" }}>
              {kind === "transfer" ? "FROM WALLET → TO WALLET *" : "WALLET / ACCOUNT *"}
            </label>
            {onCreateWallet && (
              <button
                type="button"
                onClick={() => setAddingWallet((v) => !v)}
                className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                {addingWallet ? "Cancel" : "+ New Wallet"}
              </button>
            )}
          </div>

          <div className={kind === "transfer" ? "grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] items-center gap-1.5" : ""}>
            <Dropdown
              variant="field"
              size="md"
              value={walletId}
              invalid={!walletId}
              placeholder="No wallets — add one first"
              options={activeWallets.map((w) => ({
                value: w.id,
                label: `${w.name} (${w.currency} · ${w.walletType})`,
              }))}
              onChange={handleWalletSelect}
            />

            {kind === "transfer" && (
              <>
                <ArrowRightLeft className="w-3.5 h-3.5 mx-auto" style={{ color: "var(--accent)" }} />
                <Dropdown
                  variant="field"
                  size="md"
                  value={transferToWalletId}
                  placeholder="Select destination…"
                  options={[
                    { value: "", label: "Select destination…" },
                    ...activeWallets
                      .filter((w) => w.id !== walletId)
                      .map((w) => ({
                        value: w.id,
                        label: `${w.name} (${w.currency} · ${w.walletType})`,
                      })),
                  ]}
                  onChange={setTransferToWalletId}
                />
              </>
            )}
          </div>

          {addingWallet && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
              <Input
                size="sm"
                value={newWalName}
                onChange={(e) => setNewWalName(e.target.value)}
                placeholder="Wallet name (e.g. GoPay, BCA, Cash)"
              />
              <div className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-center gap-1.5">
                <Dropdown
                  variant="field"
                  size="md"
                  value={newWalType}
                  options={WALLET_TYPES.map((wt) => ({
                    value: wt.id,
                    label: wt.label,
                  }))}
                  onChange={(v) => setNewWalType(v as WalletType)}
                />
                <Dropdown
                  variant="field"
                  size="md"
                  mono
                  value={newWalCur}
                  options={EXPENSE_CURRENCY_OPTIONS}
                  onChange={(v) => setNewWalCur(v as ExpenseCurrency)}
                />
                <Button type="button" variant="primary" onClick={() => void handleInlineCreateWallet()}>
                  Add
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Title & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_130px_92px] gap-2">
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              TITLE *
            </label>
            <Input
              autoFocus
              size="sm"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === "transfer"
                  ? "Top-up GoPay from Bank"
                  : kind === "income"
                  ? "Client Invoice #04"
                  : "Cloudflare Pro / Studio Coffee"
              }
            />
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              AMOUNT *
            </label>
            <Input
              type="number"
              size="sm"
              step="any"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="font-mono-tech text-right"
            />
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              CURRENCY
            </label>
            <Dropdown
              variant="field"
              size="md"
              mono
              value={currency}
              options={EXPENSE_CURRENCY_OPTIONS}
              onChange={setCurrency}
            />
          </div>
        </div>

        {/* Date, Category, Scope */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              DATE
            </label>
            <Input
              type="date"
              size="sm"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-mono-tech text-[11px]"
            />
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              CATEGORY
            </label>
            {kind === "transfer" ? (
              <Input size="sm" value="Transfer" disabled className="text-[11.5px] opacity-70" />
            ) : (
              <Dropdown
                variant="field"
                size="md"
                value={category}
                options={categories.map((c) => ({ value: c, label: c }))}
                onChange={setCategory}
              />
            )}
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              SCOPE / WORKSPACE
            </label>
            <Dropdown
              variant="field"
              size="md"
              value={workspaceId}
              options={[
                { value: "", label: "Personal / General" },
                ...workspaces.map((ws) => ({ value: ws.id, label: ws.name })),
              ]}
              onChange={setWorkspaceId}
            />
          </div>
        </div>

        {/* Vendor, Recurring, Tags */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              VENDOR / PAYEE
            </label>
            <Input
              size="sm"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="e.g. AWS, Tokopedia"
            />
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              RECURRING
            </label>
            <Dropdown
              variant="field"
              size="md"
              value={recurring}
              options={[
                { value: "none", label: "One-time" },
                { value: "weekly", label: "Weekly" },
                { value: "monthly", label: "Monthly" },
                { value: "yearly", label: "Yearly" },
              ]}
              onChange={setRecurring}
            />
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              TAGS
            </label>
            <Input
              size="sm"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="tax, client-a"
            />
          </div>
        </div>

        {/* Receipt & Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              RECEIPT / INVOICE FILE
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <Input
                size="sm"
                value={receiptPath}
                onChange={(e) => setReceiptPath(e.target.value)}
                placeholder="Attach image or PDF…"
                className="font-mono-tech text-[10.5px] flex-1"
              />
              {sdk.runtime.isTauri() && (
                <button
                  type="button"
                  onClick={() => void pickReceiptFile()}
                  className="h-8 px-2 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
                  title="Browse file"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                </button>
              )}
              {receiptPath && (
                <button
                  type="button"
                  onClick={() => {
                    setReceiptPath("");
                    setReceiptWorkspaceId("");
                  }}
                  className="h-8 px-2 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0">
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              NOTE
            </label>
            <Input
              size="sm"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional memo or reference…"
            />
          </div>
        </div>

        {error && (
          <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" type="button" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button variant="primary" type="submit" disabled={saving || !walletId}>
            {saving ? "Saving…" : initialEntry ? "Save Changes" : "Save Entry"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
