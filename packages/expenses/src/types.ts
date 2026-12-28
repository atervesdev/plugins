import { getAtervesSdk } from "@aterves/plugin-sdk";

const sdk = getAtervesSdk();

export const EXPENSE_PLUGIN_ID = "aterves.expenses";

export type ExpenseKind = "expense" | "income" | "transfer";
export type ExpenseCurrency = string;
export const EXPENSE_CURRENCY_OPTIONS = sdk.regional.REGIONAL_CURRENCIES.map(
  ({ code, name }) => ({
    value: code,
    label: `${code} · ${name}`,
  })
);
export type ExpenseRecurring = "none" | "weekly" | "monthly" | "yearly";
export type WalletType = "cash" | "ewallet" | "bank" | "card" | "crypto" | "other";

export interface ExpenseWallet {
  id: string;
  name: string;
  walletType: WalletType | string;
  currency: string;
  initialBalance: number;
  note: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WalletInput {
  name: string;
  walletType: WalletType | string;
  currency: string;
  initialBalance?: number;
  note?: string;
  archived?: boolean;
}

export interface ExpenseEntry {
  id: string;
  workspaceId: string;
  walletId: string;
  transferToWalletId: string;
  kind: ExpenseKind;
  amount: number;
  currency: string;
  category: string;
  title: string;
  vendor: string;
  date: string; // YYYY-MM-DD
  paymentMethod: string;
  recurring: ExpenseRecurring | string;
  tags: string[];
  note: string;
  receiptPath: string;
  receiptWorkspaceId: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExpenseInput {
  workspaceId?: string;
  walletId: string;
  transferToWalletId?: string;
  kind: ExpenseKind;
  amount: number;
  currency: string;
  category: string;
  title: string;
  vendor?: string;
  date: string;
  paymentMethod?: string;
  recurring?: string;
  tags?: string[];
  note?: string;
  receiptPath?: string;
  receiptWorkspaceId?: string;
}

export interface ExpenseBudget {
  id: string;
  scope: string; // "all" | "__personal__" | workspaceId
  month: string; // "default" | "YYYY-MM"
  category: string; // "__total__" | category name
  amount: number;
  currency: string;
  updatedAt: number;
}

export interface UpsertBudgetInput {
  scope: string;
  month: string;
  category: string;
  amount: number;
  currency: string;
}

export const WALLET_TYPES: { id: WalletType; label: string; jp: string }[] = [
  { id: "cash", label: "Cash", jp: "現金" },
  { id: "ewallet", label: "E-Wallet", jp: "電子財布" },
  { id: "bank", label: "Bank", jp: "銀行" },
  { id: "card", label: "Card", jp: "カード" },
  { id: "crypto", label: "Crypto", jp: "暗号資産" },
  { id: "other", label: "Other", jp: "その他" },
];

export const EXPENSE_CATEGORIES = [
  "Software & SaaS",
  "Cloud & Hosting",
  "Hardware & Gear",
  "Food & Coffee",
  "Transport",
  "Studio & Rent",
  "Utilities",
  "Subscriptions",
  "Marketing",
  "Health",
  "Entertainment",
  "Other",
] as const;

export const INCOME_CATEGORIES = [
  "Client / Freelance",
  "Salary",
  "Product Sales",
  "Royalties",
  "Refund",
  "Other Income",
] as const;

export interface FxRates {
  usd: number;
  jpy: number;
  idr: number;
  rates?: Record<string, number>;
  fetchedAt?: number;
}

export const DEFAULT_FX_RATES: FxRates = {
  usd: 1,
  jpy: 155,
  idr: 16200,
};

export interface WalletBalanceSummary {
  wallet: ExpenseWallet;
  balance: number;
  totalIn: number;
  totalOut: number;
  txCount: number;
}
