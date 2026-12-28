import { useState } from "react";
import { Trash2 } from "lucide-react";
import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCY_OPTIONS,
  type ExpenseBudget,
  type ExpenseCurrency,
  type UpsertBudgetInput,
} from "./api";

const sdk = getAtervesSdk();
const { Button, Checkbox, Dropdown, Input, Modal } = sdk.ui;

interface BudgetModalProps {
  scope: string;
  month: string;
  displayCurrency: ExpenseCurrency;
  budgets: ExpenseBudget[];
  onClose: () => void;
  onSaveBudget: (input: UpsertBudgetInput) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

export function BudgetModal({
  scope,
  month,
  displayCurrency,
  budgets,
  onClose,
  onSaveBudget,
  onDeleteBudget,
}: BudgetModalProps) {
  const [category, setCategory] = useState("__total__");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<ExpenseCurrency>(displayCurrency);
  const [applyDefault, setApplyDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  const scopedBudgets = budgets.filter(
    (b) => b.scope === scope && (b.month === month || b.month === "default")
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onSaveBudget({
        scope,
        month: applyDefault ? "default" : month === "all" ? "default" : month,
        category,
        amount: num,
        currency,
      });
      setAmount("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Monthly Budgets" size="lg" onClose={onClose}>
      <div className="p-4 space-y-4">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_120px_92px] gap-2">
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                TARGET
              </label>
              <Dropdown
                variant="field"
                size="md"
                value={category}
                options={[
                  { value: "__total__", label: "Total Monthly Cap" },
                  ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
                onChange={setCategory}
              />
            </div>
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                LIMIT
              </label>
              <Input
                type="number"
                size="sm"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
                className="font-mono-tech text-right"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                CUR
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

          <div className="flex items-center justify-between">
            <Checkbox
              checked={applyDefault}
              onChange={(e) => setApplyDefault(e.target.checked)}
              className="text-[11.5px]"
              label={
                <span style={{ color: "var(--ink-muted)" }}>
                  Apply as recurring default monthly limit
                </span>
              }
            />
            <Button variant="primary" type="submit" disabled={saving || !amount}>
              Set Limit
            </Button>
          </div>
        </form>

        <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--rule)" }}>
          <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            ACTIVE BUDGET RULES
          </div>
          {scopedBudgets.length === 0 ? (
            <div className="text-[12px] py-3 font-light" style={{ color: "var(--ink-muted)" }}>
              No budgets configured for this scope yet.
            </div>
          ) : (
            <div className="divide-y border rounded-[2px]" style={{ borderColor: "var(--rule)" }}>
              {scopedBudgets.map((b) => (
                <div key={b.id} className="px-3 py-2 flex items-center justify-between text-[12px]">
                  <div>
                    <span style={{ color: "var(--ink-primary)" }}>
                      {b.category === "__total__" ? "Total Monthly Cap" : b.category}
                    </span>
                    <span className="font-mono-tech text-[9.5px] ml-2" style={{ color: "var(--ink-faint)" }}>
                      ({b.month === "default" ? "Every month" : b.month})
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-[11.5px]" style={{ color: "var(--accent)" }}>
                      {b.amount.toLocaleString()} {b.currency}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDeleteBudget(b.id)}
                      className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

