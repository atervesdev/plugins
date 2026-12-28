import { nowUnix, sdk, storage } from "./db";
import type {
  ExpenseEntry,
  ExpenseWallet,
  FxRates,
  WalletBalanceSummary,
} from "./types";

const KV_FX_CACHE = "fxRatesCache";

export async function loadCachedFxRates(): Promise<FxRates | null> {
  try {
    const cached = await storage.get<FxRates>(KV_FX_CACHE);
    if (cached && typeof cached.jpy === "number" && typeof cached.idr === "number") {
      return cached;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function fetchAndCacheFxRates(forceRefresh = false): Promise<FxRates> {
  const fx = await sdk.currency.fetchRates(forceRefresh);
  const packed: FxRates = {
    usd: 1,
    jpy: fx.rates.JPY || 155,
    idr: fx.rates.IDR || 16200,
    rates: fx.rates,
    fetchedAt: fx.fetchedAt || nowUnix(),
  };
  void storage.set(KV_FX_CACHE, packed).catch(() => {});
  return packed;
}

export function convertLedgerAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: FxRates
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return amount;
  const rate = (code: string) =>
    code === "USD"
      ? 1
      : rates.rates?.[code] ??
        (code === "JPY" ? rates.jpy : code === "IDR" ? rates.idr : 0);
  const usdVal = amount / (rate(from) || 1);
  return usdVal * (rate(to) || 1);
}

export function formatLedgerMoney(amount: number, currency: string): string {
  const cur = currency.toUpperCase();
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (cur === "JPY") {
    return `${sign}¥${Math.round(abs).toLocaleString("en-US")}`;
  }
  const meta = sdk.regional.REGIONAL_CURRENCIES.find((entry) => entry.code === cur);
  const decimals = cur === "IDR" || cur === "VND" ? 0 : 2;
  return `${sign}${meta?.symbol ?? `${cur} `}${abs.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function computeWalletBalances(
  wallets: ExpenseWallet[],
  allEntries: ExpenseEntry[],
  rates: FxRates
): Map<string, WalletBalanceSummary> {
  const map = new Map<string, WalletBalanceSummary>();
  for (const w of wallets) {
    map.set(w.id, {
      wallet: w,
      balance: w.initialBalance,
      totalIn: 0,
      totalOut: 0,
      txCount: 0,
    });
  }

  for (const e of allEntries) {
    const src = map.get(e.walletId);
    if (src) {
      const nativeAmt = convertLedgerAmount(e.amount, e.currency, src.wallet.currency, rates);
      src.txCount += 1;
      if (e.kind === "income") {
        src.balance += nativeAmt;
        src.totalIn += nativeAmt;
      } else {
        src.balance -= nativeAmt;
        src.totalOut += nativeAmt;
      }
    }
    if (e.kind === "transfer" && e.transferToWalletId) {
      const dst = map.get(e.transferToWalletId);
      if (dst) {
        const nativeAmt = convertLedgerAmount(e.amount, e.currency, dst.wallet.currency, rates);
        dst.txCount += 1;
        dst.balance += nativeAmt;
        dst.totalIn += nativeAmt;
      }
    }
  }

  return map;
}
