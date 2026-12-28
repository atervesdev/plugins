import { getAtervesSdk } from "@aterves/plugin-sdk";
import {
  EXPENSE_PLUGIN_ID,
  type ExpenseBudget,
  type ExpenseEntry,
  type ExpenseKind,
  type ExpenseWallet,
} from "./types";

export const sdk = getAtervesSdk();
export const db = sdk.createPluginDb(EXPENSE_PLUGIN_ID);
export const storage = sdk.createPluginStorage(EXPENSE_PLUGIN_ID);

let schemaReady: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!sdk.runtime.isTauri()) return Promise.resolve();
  if (!schemaReady) {
    schemaReady = db
      .transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS expense_wallets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            wallet_type TEXT NOT NULL DEFAULT 'cash',
            currency TEXT NOT NULL DEFAULT 'IDR',
            initial_balance REAL NOT NULL DEFAULT 0.0,
            note TEXT NOT NULL DEFAULT '',
            archived INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )`,
        },
        {
          sql: `CREATE TABLE IF NOT EXISTS expenses (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            wallet_id TEXT NOT NULL DEFAULT '',
            transfer_to_wallet_id TEXT NOT NULL DEFAULT '',
            kind TEXT NOT NULL DEFAULT 'expense',
            amount REAL NOT NULL DEFAULT 0.0,
            currency TEXT NOT NULL DEFAULT 'USD',
            category TEXT NOT NULL DEFAULT 'Other',
            title TEXT NOT NULL DEFAULT '',
            vendor TEXT NOT NULL DEFAULT '',
            date TEXT NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Card',
            recurring TEXT NOT NULL DEFAULT 'none',
            tags_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            receipt_path TEXT NOT NULL DEFAULT '',
            receipt_workspace_id TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC)`,
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_expenses_workspace ON expenses(workspace_id)`,
        },
        {
          sql: `CREATE TABLE IF NOT EXISTS expense_budgets (
            id TEXT PRIMARY KEY,
            scope TEXT NOT NULL DEFAULT 'all',
            month TEXT NOT NULL DEFAULT 'default',
            category TEXT NOT NULL DEFAULT '__total__',
            amount REAL NOT NULL DEFAULT 0.0,
            currency TEXT NOT NULL DEFAULT 'USD',
            updated_at INTEGER NOT NULL,
            UNIQUE(scope, month, category)
          )`,
        },
      ])
      .then(() => undefined);
  }
  return schemaReady;
}

export function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}

export function normalizeKind(raw: string): ExpenseKind {
  const lower = raw.trim().toLowerCase();
  if (lower === "income") return "income";
  if (lower === "transfer") return "transfer";
  return "expense";
}

export function rowToWallet(row: Record<string, unknown>): ExpenseWallet {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    walletType: String(row.wallet_type ?? "other"),
    currency: String(row.currency ?? "IDR"),
    initialBalance: Number(row.initial_balance ?? 0),
    note: String(row.note ?? ""),
    archived: Number(row.archived ?? 0) !== 0,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function rowToExpense(row: Record<string, unknown>): ExpenseEntry {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json ?? "[]"));
    if (Array.isArray(parsed)) {
      tags = parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    tags = [];
  }
  return {
    id: String(row.id ?? ""),
    workspaceId: String(row.workspace_id ?? ""),
    walletId: String(row.wallet_id ?? ""),
    transferToWalletId: String(row.transfer_to_wallet_id ?? ""),
    kind: normalizeKind(String(row.kind ?? "expense")),
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "IDR"),
    category: String(row.category ?? "Other"),
    title: String(row.title ?? ""),
    vendor: String(row.vendor ?? ""),
    date: String(row.date ?? ""),
    paymentMethod: String(row.payment_method ?? "Wallet"),
    recurring: String(row.recurring ?? "none"),
    tags,
    note: String(row.note ?? ""),
    receiptPath: String(row.receipt_path ?? ""),
    receiptWorkspaceId: String(row.receipt_workspace_id ?? ""),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function rowToBudget(row: Record<string, unknown>): ExpenseBudget {
  return {
    id: String(row.id ?? ""),
    scope: String(row.scope ?? "all"),
    month: String(row.month ?? "default"),
    category: String(row.category ?? "__total__"),
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "USD"),
    updatedAt: Number(row.updated_at ?? 0),
  };
}
