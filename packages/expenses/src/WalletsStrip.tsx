import { Plus } from "lucide-react";
import {
  convertLedgerAmount,
  formatLedgerMoney,
  type ExpenseCurrency,
  type ExpenseWallet,
  type FxRates,
  type WalletBalanceSummary,
} from "./api";
import { WalletTypeIcon } from "./WalletTypeIcon";

interface WalletsStripProps {
  activeWallets: ExpenseWallet[];
  walletMap: Map<string, ExpenseWallet>;
  walletBalances: Map<string, WalletBalanceSummary>;
  walletFilter: string;
  totalWalletsBalance: number;
  displayCurrency: ExpenseCurrency;
  fxRates: FxRates;
  onSelectWallet: (id: string) => void;
  onClearFilter: () => void;
  onAddWallet: () => void;
}

export function WalletsStrip({
  activeWallets,
  walletMap,
  walletBalances,
  walletFilter,
  totalWalletsBalance,
  displayCurrency,
  fxRates,
  onSelectWallet,
  onClearFilter,
  onAddWallet,
}: WalletsStripProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
        <span>
          WALLETS &amp; ACCOUNTS · 口座・財布
          {walletFilter !== "all" && (
            <button
              type="button"
              onClick={onClearFilter}
              className="ml-2 underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              CLEAR FILTER ({walletMap.get(walletFilter)?.name})
            </button>
          )}
        </span>
        <span>
          TOTAL LIQUID: {formatLedgerMoney(totalWalletsBalance, displayCurrency)}
        </span>
      </div>

      <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
        {activeWallets.map((w) => {
          const summary = walletBalances.get(w.id);
          const nativeBal = summary ? summary.balance : w.initialBalance;
          const convertedBal = convertLedgerAmount(
            nativeBal,
            w.currency,
            displayCurrency,
            fxRates
          );
          const selected = walletFilter === w.id;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => onSelectWallet(w.id)}
              className="min-w-[184px] max-w-[220px] shrink-0 border rounded-[3px] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer relative"
              style={{
                backgroundColor: selected ? "var(--bg-active)" : "var(--bg-surface)",
                borderColor: selected ? "var(--accent)" : "var(--rule)",
              }}
            >
              {selected && (
                <span
                  className="absolute top-0 left-0 right-0 h-[2px]"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span style={{ color: "var(--accent)" }}>
                    <WalletTypeIcon type={w.walletType} className="w-3.5 h-3.5 stroke-[1.45]" />
                  </span>
                  <span
                    className="text-[12.5px] font-medium truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {w.name}
                  </span>
                </span>
                <span
                  className="font-mono-tech text-[8.5px] uppercase px-1 py-[0.5px] border rounded-[2px] shrink-0"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                >
                  {w.walletType}
                </span>
              </div>

              <div
                className="font-mono-tech text-[17px] font-light mt-2 tabular-nums truncate"
                style={{ color: nativeBal < 0 ? "var(--accent)" : "var(--ink-primary)" }}
              >
                {formatLedgerMoney(nativeBal, w.currency)}
              </div>

              <div className="flex items-center justify-between font-mono-tech text-[9px] mt-1" style={{ color: "var(--ink-faint)" }}>
                <span>
                  {w.currency.toUpperCase() !== displayCurrency
                    ? `≈ ${formatLedgerMoney(convertedBal, displayCurrency)}`
                    : `${summary?.txCount ?? 0} tx`}
                </span>
                <span>{w.currency}</span>
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onAddWallet}
          className="min-w-[136px] shrink-0 border border-dashed rounded-[3px] px-3 py-3 flex flex-col items-center justify-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
        >
          <Plus className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="font-mono-tech text-[9.5px] tracking-[0.1em]">
            ADD WALLET
          </span>
        </button>
      </div>
    </div>
  );
}
