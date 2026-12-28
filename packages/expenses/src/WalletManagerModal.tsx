import { useState } from "react";
import { Archive, Edit3, Plus, Trash2 } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  EXPENSE_CURRENCY_OPTIONS,
  formatLedgerMoney,
  WALLET_TYPES,
  type ExpenseCurrency,
  type ExpenseWallet,
  type WalletBalanceSummary,
  type WalletInput,
  type WalletType,
} from "./api";
import { WalletTypeIcon } from "./WalletTypeIcon";

const sdk = getAtervesSdk();
const { Button, Dropdown, Input, Modal } = sdk.ui;

interface WalletManagerModalProps {
  wallets: ExpenseWallet[];
  balances: Map<string, WalletBalanceSummary>;
  defaultCurrency: ExpenseCurrency;
  onClose: () => void;
  onCreate: (input: WalletInput) => Promise<void>;
  onUpdate: (id: string, input: WalletInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function WalletManagerModal({
  wallets,
  balances,
  defaultCurrency,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: WalletManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [walletType, setWalletType] = useState("");
  const [currency, setCurrency] = useState<ExpenseCurrency>(defaultCurrency);
  const [initialBalance, setInitialBalance] = useState("0");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setWalletType("");
    setCurrency(defaultCurrency);
    setInitialBalance("0");
    setNote("");
    setError(null);
  };

  const startEdit = (w: ExpenseWallet) => {
    setEditingId(w.id);
    setName(w.name);
    setWalletType((w.walletType as WalletType) || "other");
    setCurrency((w.currency as ExpenseCurrency) || defaultCurrency);
    setInitialBalance(String(w.initialBalance));
    setNote(w.note);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Wallet name is required.");
      return;
    }
    if (!walletType.trim()) {
      setError("Wallet type is required. Choose a suggestion or enter your own.");
      return;
    }
    const initBal = Number(initialBalance) || 0;
    setSaving(true);
    setError(null);
    try {
      const payload: WalletInput = {
        name: name.trim(),
        walletType: walletType.trim(),
        currency,
        initialBalance: initBal,
        note: note.trim(),
        archived: editingId
          ? wallets.find((w) => w.id === editingId)?.archived ?? false
          : false,
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await onDelete(id);
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal title="Wallets & Accounts / 口座・財布" size="xl" onClose={onClose}>
      <div className="p-4 space-y-4">
        {/* Add / Edit Wallet Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-3 border rounded-[2px] space-y-3"
          style={{ borderColor: "var(--rule-strong)", backgroundColor: "var(--bg-canvas)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>{editingId ? "EDIT WALLET" : "ADD NEW WALLET"}</span>
            {editingId && (
              <button type="button" onClick={resetForm} className="hover:underline cursor-pointer" style={{ color: "var(--accent)" }}>
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                NAME *
              </label>
              <Input
                size="sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. GoPay, Cash, BCA, Wise"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                OPENING BAL.
              </label>
              <Input
                type="number"
                size="sm"
                step="any"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="font-mono-tech text-right"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                TYPE
              </label>
              <div className="flex gap-1.5">
                <Input
                  size="sm"
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value)}
                  placeholder="Enter a custom type"
                />
                <Dropdown
                  variant="field"
                  size="md"
                  value={WALLET_TYPES.some((wt) => wt.id === walletType) ? walletType : ""}
                  placeholder="Choose"
                  ariaLabel="Choose wallet type"
                  options={WALLET_TYPES.map((wt) => ({
                    value: wt.id,
                    label: `${wt.label} (${wt.jp})`,
                  }))}
                  onChange={setWalletType}
                  className="w-[112px] shrink-0"
                />
              </div>
            </div>
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                CURRENCY
              </label>
              <Dropdown
                variant="field"
                size="md"
                mono
                value={currency}
                options={EXPENSE_CURRENCY_OPTIONS}
                onChange={(v) => setCurrency(v as ExpenseCurrency)}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <Input
              size="sm"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (account last 4 digits, purpose…)"
              className="flex-1"
            />
            <Button variant="primary" type="submit" disabled={saving || !name.trim()}>
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? "Update Wallet" : "Add Wallet"}</span>
            </Button>
          </div>

          {error && (
            <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
              {error}
            </div>
          )}
        </form>

        {/* Existing Wallets List */}
        <div className="space-y-2">
          <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            YOUR WALLETS ({wallets.length})
          </div>
          <div className="divide-y border rounded-[2px]" style={{ borderColor: "var(--rule)" }}>
            {wallets.map((w) => {
              const summary = balances.get(w.id);
              const bal = summary?.balance ?? w.initialBalance;
              return (
                <div
                  key={w.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                  style={{ opacity: w.archived ? 0.55 : 1 }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span style={{ color: "var(--accent)" }}>
                      <WalletTypeIcon type={w.walletType} className="w-4 h-4 stroke-[1.4]" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                          {w.name}
                        </span>
                        <span
                          className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] border rounded-[2px]"
                          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                        >
                          {w.walletType} · {w.currency}
                        </span>
                        {w.archived && (
                          <span className="font-mono-tech text-[9px] uppercase" style={{ color: "var(--ink-faint)" }}>
                            ARCHIVED
                          </span>
                        )}
                      </div>
                      <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                        Opening {formatLedgerMoney(w.initialBalance, w.currency)} · {summary?.txCount ?? 0} tx
                        {w.note ? ` · ${w.note}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="font-mono-tech text-[12px] tabular-nums mr-1"
                      style={{ color: bal < 0 ? "var(--accent)" : "var(--ink-primary)" }}
                    >
                      {formatLedgerMoney(bal, w.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(w)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title="Edit wallet"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdate(w.id, {
                          name: w.name,
                          walletType: w.walletType,
                          currency: w.currency,
                          initialBalance: w.initialBalance,
                          note: w.note,
                          archived: !w.archived,
                        })
                      }
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title={w.archived ? "Unarchive wallet" : "Archive wallet"}
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(w.id)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-faint)" }}
                      title="Delete wallet (only if 0 linked transactions)"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
