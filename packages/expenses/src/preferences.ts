import { sdk, storage } from "./db";
import type { ExpenseCurrency } from "./types";

const KV_DISPLAY_CURRENCY = "displayCurrency";

let cachedDisplayCurrency: ExpenseCurrency | null = null;
const displayCurrencyListeners = new Set<(currency: ExpenseCurrency) => void>();

function parseExpenseCurrency(raw?: unknown): ExpenseCurrency | null {
  return typeof raw === "string" && sdk.regional.isCurrencyPreference(raw) ? raw : null;
}

export function loadExpenseDisplayCurrency(): ExpenseCurrency {
  return cachedDisplayCurrency ?? "IDR";
}

export async function hydrateExpenseDisplayCurrency(
  fallbackCurrency?: string
): Promise<ExpenseCurrency> {
  try {
    const stored = parseExpenseCurrency(await storage.get<string>(KV_DISPLAY_CURRENCY));
    const resolved = stored ?? parseExpenseCurrency(fallbackCurrency) ?? cachedDisplayCurrency ?? "IDR";
    if (cachedDisplayCurrency !== resolved) {
      cachedDisplayCurrency = resolved;
      displayCurrencyListeners.forEach((fn) => fn(resolved));
    }
    return resolved;
  } catch {
    return loadExpenseDisplayCurrency();
  }
}

export function saveExpenseDisplayCurrency(next: ExpenseCurrency): void {
  const normalized = parseExpenseCurrency(next) ?? next.toUpperCase();
  cachedDisplayCurrency = normalized;
  displayCurrencyListeners.forEach((fn) => fn(normalized));
  void storage.set(KV_DISPLAY_CURRENCY, normalized).catch(() => {});
}

export function subscribeExpenseDisplayCurrency(
  listener: (currency: ExpenseCurrency) => void
): () => void {
  displayCurrencyListeners.add(listener);
  return () => {
    displayCurrencyListeners.delete(listener);
  };
}
