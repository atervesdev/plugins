import { generateId, getAtervesSdk } from "@aterves/plugin-sdk";

const PLUGIN_ID = "aterves.expenses";
const sdk = getAtervesSdk();
const db = sdk.createPluginDb(PLUGIN_ID);
const storage = sdk.createPluginStorage(PLUGIN_ID);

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

const KV_DISPLAY_CURRENCY = "displayCurrency";
const KV_FX_CACHE = "fxRatesCache";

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

// ─── Isolated SQLite Schema & Mappers ───────────────────────────────────────

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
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

function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}

function normalizeKind(raw: string): ExpenseKind {
  const lower = raw.trim().toLowerCase();
  if (lower === "income") return "income";
  if (lower === "transfer") return "transfer";
  return "expense";
}

function rowToWallet(row: Record<string, unknown>): ExpenseWallet {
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

function rowToExpense(row: Record<string, unknown>): ExpenseEntry {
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

function rowToBudget(row: Record<string, unknown>): ExpenseBudget {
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

// ─── Wallet Operations ──────────────────────────────────────────────────────

export async function listExpenseWallets(): Promise<ExpenseWallet[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const rows = await db.query(
    `SELECT id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at
     FROM expense_wallets
     ORDER BY archived ASC, created_at ASC`
  );
  return rows.map(rowToWallet);
}

export async function createExpenseWallet(input: WalletInput): Promise<ExpenseWallet> {
  const name = input.name.trim();
  if (!name) throw new Error("Wallet name cannot be empty");
  const initialBalance = input.initialBalance ?? 0;
  if (!Number.isFinite(initialBalance)) {
    throw new Error("Initial balance must be a valid number");
  }
  const walletType = input.walletType.trim().toLowerCase() || "other";
  const currency = input.currency.trim().toUpperCase() || "IDR";
  const note = (input.note ?? "").trim();
  const archived = Boolean(input.archived);
  const now = nowUnix();
  const id = generateId("wal");

  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    await db.execute(
      `INSERT INTO expense_wallets (id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
      [id, name, walletType, currency, initialBalance, note, archived ? 1 : 0, now]
    );
  }
  const created: ExpenseWallet = {
    id,
    name,
    walletType,
    currency,
    initialBalance,
    note,
    archived,
    createdAt: now,
    updatedAt: now,
  };
  sdk.events.emit("expenses:changed");
  return created;
}

export async function updateExpenseWallet(
  id: string,
  input: WalletInput
): Promise<ExpenseWallet> {
  const name = input.name.trim();
  if (!name) throw new Error("Wallet name cannot be empty");
  const initialBalance = input.initialBalance ?? 0;
  if (!Number.isFinite(initialBalance)) {
    throw new Error("Initial balance must be a valid number");
  }
  const walletType = input.walletType.trim().toLowerCase() || "other";
  const currency = input.currency.trim().toUpperCase() || "IDR";
  const note = (input.note ?? "").trim();
  const archived = Boolean(input.archived);
  const now = nowUnix();

  let createdAt = now;
  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    const existing = await db.query(
      `SELECT created_at FROM expense_wallets WHERE id = ?1`,
      [id]
    );
    if (existing[0]?.created_at) {
      createdAt = Number(existing[0].created_at);
    }
    await db.execute(
      `UPDATE expense_wallets
       SET name = ?1, wallet_type = ?2, currency = ?3, initial_balance = ?4,
           note = ?5, archived = ?6, updated_at = ?7
       WHERE id = ?8`,
      [name, walletType, currency, initialBalance, note, archived ? 1 : 0, now, id]
    );
  }
  sdk.events.emit("expenses:changed");
  return {
    id,
    name,
    walletType,
    currency,
    initialBalance,
    note,
    archived,
    createdAt,
    updatedAt: now,
  };
}

export async function deleteExpenseWallet(id: string): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  const rows = await db.query(
    `SELECT COUNT(*) AS cnt FROM expenses WHERE wallet_id = ?1 OR transfer_to_wallet_id = ?1`,
    [id]
  );
  const linked = Number(rows[0]?.cnt ?? 0);
  if (linked > 0) {
    throw new Error(
      `Cannot delete wallet with ${linked} linked transaction(s). Archive it or reassign transactions first.`
    );
  }
  await db.execute(`DELETE FROM expense_wallets WHERE id = ?1`, [id]);
  sdk.events.emit("expenses:changed");
}

// ─── Expense Operations ─────────────────────────────────────────────────────

export async function listExpenses(
  workspaceId?: string,
  month?: string
): Promise<ExpenseEntry[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();

  const clauses: string[] = ["1=1"];
  const params: unknown[] = [];

  const ws = (workspaceId ?? "").trim();
  if (ws === "__personal__") {
    clauses.push(`workspace_id = ''`);
  } else if (ws && ws !== "all") {
    params.push(ws);
    clauses.push(`workspace_id = ?${params.length}`);
  }

  const mp = (month ?? "").trim();
  if (mp && mp !== "all") {
    params.push(`${mp}%`);
    clauses.push(`date LIKE ?${params.length}`);
  }

  const rows = await db.query(
    `SELECT id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
            category, title, vendor, date, payment_method, recurring, tags_json, note,
            receipt_path, receipt_workspace_id, created_at, updated_at
     FROM expenses
     WHERE ${clauses.join(" AND ")}
     ORDER BY date DESC, created_at DESC
     LIMIT 2000`,
    params
  );
  return rows.map(rowToExpense);
}

function normalizeExpenseInput(input: ExpenseInput) {
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new Error("Amount must be a non-negative number");
  }
  const title = input.title.trim();
  if (!title) throw new Error("Title cannot be empty");
  const date = input.date.trim();
  if (date.length < 8) throw new Error("Date must be YYYY-MM-DD");
  const walletId = (input.walletId ?? "").trim();
  if (!walletId) {
    throw new Error("A wallet must be selected for every transaction.");
  }
  const kind = normalizeKind(input.kind);
  const transferToWalletId =
    kind === "transfer" ? (input.transferToWalletId ?? "").trim() : "";
  if (kind === "transfer" && (!transferToWalletId || transferToWalletId === walletId)) {
    throw new Error("Select a different destination wallet for transfers");
  }
  const workspaceId = (input.workspaceId ?? "").trim();
  const currency = (input.currency ?? "").trim().toUpperCase() || "IDR";
  const category =
    kind === "transfer" ? "Transfer" : (input.category ?? "").trim() || "Other";
  const vendor = (input.vendor ?? "").trim();
  const paymentMethod = (input.paymentMethod ?? "Wallet").trim() || "Wallet";
  const recurring = (input.recurring ?? "none").trim() || "none";
  const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
  const note = (input.note ?? "").trim();
  const receiptPath = (input.receiptPath ?? "").trim();
  const receiptWorkspaceId = (input.receiptWorkspaceId ?? "").trim();

  return {
    workspaceId,
    walletId,
    transferToWalletId,
    kind,
    amount: input.amount,
    currency,
    category,
    title,
    vendor,
    date,
    paymentMethod,
    recurring,
    tags,
    note,
    receiptPath,
    receiptWorkspaceId,
  };
}

export async function createExpense(input: ExpenseInput): Promise<ExpenseEntry> {
  const clean = normalizeExpenseInput(input);
  const id = generateId("exp");
  const now = nowUnix();

  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    await db.execute(
      `INSERT INTO expenses (
         id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
         category, title, vendor, date, payment_method, recurring, tags_json, note,
         receipt_path, receipt_workspace_id, created_at, updated_at
       ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)`,
      [
        id,
        clean.workspaceId,
        clean.walletId,
        clean.transferToWalletId,
        clean.kind,
        clean.amount,
        clean.currency,
        clean.category,
        clean.title,
        clean.vendor,
        clean.date,
        clean.paymentMethod,
        clean.recurring,
        JSON.stringify(clean.tags),
        clean.note,
        clean.receiptPath,
        clean.receiptWorkspaceId,
        now,
        now,
      ]
    );
  }
  sdk.events.emit("expenses:changed");
  return {
    id,
    ...clean,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateExpense(
  id: string,
  input: ExpenseInput
): Promise<ExpenseEntry> {
  const clean = normalizeExpenseInput(input);
  const now = nowUnix();
  let createdAt = now;

  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    const existing = await db.query(
      `SELECT created_at FROM expenses WHERE id = ?1`,
      [id]
    );
    if (existing[0]?.created_at) {
      createdAt = Number(existing[0].created_at);
    }
    await db.execute(
      `UPDATE expenses SET
         workspace_id = ?1, wallet_id = ?2, transfer_to_wallet_id = ?3, kind = ?4,
         amount = ?5, currency = ?6, category = ?7, title = ?8, vendor = ?9, date = ?10,
         payment_method = ?11, recurring = ?12, tags_json = ?13, note = ?14,
         receipt_path = ?15, receipt_workspace_id = ?16, updated_at = ?17
       WHERE id = ?18`,
      [
        clean.workspaceId,
        clean.walletId,
        clean.transferToWalletId,
        clean.kind,
        clean.amount,
        clean.currency,
        clean.category,
        clean.title,
        clean.vendor,
        clean.date,
        clean.paymentMethod,
        clean.recurring,
        JSON.stringify(clean.tags),
        clean.note,
        clean.receiptPath,
        clean.receiptWorkspaceId,
        now,
        id,
      ]
    );
  }
  sdk.events.emit("expenses:changed");
  return {
    id,
    ...clean,
    createdAt,
    updatedAt: now,
  };
}

export async function deleteExpense(id: string): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  await db.execute(`DELETE FROM expenses WHERE id = ?1`, [id]);
  sdk.events.emit("expenses:changed");
}

export async function bulkImportExpenses(entries: ExpenseInput[]): Promise<number> {
  if (!sdk.runtime.isTauri()) return 0;
  await ensureSchema();
  const now = nowUnix();
  const statements: Array<{ sql: string; params: unknown[] }> = [];

  for (const raw of entries) {
    try {
      const clean = normalizeExpenseInput(raw);
      statements.push({
        sql: `INSERT INTO expenses (
                id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
                category, title, vendor, date, payment_method, recurring, tags_json, note,
                receipt_path, receipt_workspace_id, created_at, updated_at
              ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)`,
        params: [
          generateId("exp"),
          clean.workspaceId,
          clean.walletId,
          clean.transferToWalletId,
          clean.kind,
          clean.amount,
          clean.currency,
          clean.category,
          clean.title,
          clean.vendor,
          clean.date,
          clean.paymentMethod,
          clean.recurring,
          JSON.stringify(clean.tags),
          clean.note,
          clean.receiptPath,
          clean.receiptWorkspaceId,
          now,
          now,
        ],
      });
    } catch {
      // skip invalid CSV rows
    }
  }

  if (statements.length > 0) {
    await db.transaction(statements);
    sdk.events.emit("expenses:changed");
  }
  return statements.length;
}

export async function listExpenseBudgets(): Promise<ExpenseBudget[]> {
  if (!sdk.runtime.isTauri()) return [];
  await ensureSchema();
  const rows = await db.query(
    `SELECT id, scope, month, category, amount, currency, updated_at
     FROM expense_budgets
     ORDER BY scope ASC, month ASC, category ASC`
  );
  return rows.map(rowToBudget);
}

export async function upsertExpenseBudget(
  input: UpsertBudgetInput
): Promise<ExpenseBudget> {
  const now = nowUnix();
  const scope = input.scope.trim() || "all";
  const month = input.month.trim() || "default";
  const category = input.category.trim() || "__total__";
  const currency = input.currency.trim().toUpperCase() || "USD";
  const id = generateId("bud");

  if (sdk.runtime.isTauri()) {
    await ensureSchema();
    await db.execute(
      `INSERT INTO expense_budgets (id, scope, month, category, amount, currency, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT(scope, month, category) DO UPDATE SET
         amount = excluded.amount,
         currency = excluded.currency,
         updated_at = excluded.updated_at`,
      [id, scope, month, category, input.amount, currency, now]
    );
    const saved = await db.query(
      `SELECT id, scope, month, category, amount, currency, updated_at
       FROM expense_budgets
       WHERE scope = ?1 AND month = ?2 AND category = ?3`,
      [scope, month, category]
    );
    sdk.events.emit("expenses:changed");
    if (saved[0]) return rowToBudget(saved[0]);
  }
  sdk.events.emit("expenses:changed");
  return { id, scope, month, category, amount: input.amount, currency, updatedAt: now };
}

export async function deleteExpenseBudget(id: string): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  await db.execute(`DELETE FROM expense_budgets WHERE id = ?1`, [id]);
  sdk.events.emit("expenses:changed");
}

export async function rewriteMovedReceiptPath(payload: {
  oldWorkspaceId: string;
  newWorkspaceId?: string;
  oldRelPath: string;
  newRelPath: string;
  oldAbsPath: string;
  newAbsPath: string;
}): Promise<void> {
  if (!sdk.runtime.isTauri()) return;
  await ensureSchema();
  const targetWs = payload.newWorkspaceId ?? payload.oldWorkspaceId;
  const oldAbsFwd = payload.oldAbsPath.replace(/\\/g, "/");
  await db.transaction([
    {
      sql: `UPDATE expenses
            SET receipt_path = ?1, receipt_workspace_id = ?2
            WHERE receipt_workspace_id = ?3 AND receipt_path = ?4`,
      params: [payload.newRelPath, targetWs, payload.oldWorkspaceId, payload.oldRelPath],
    },
    {
      sql: `UPDATE expenses
            SET receipt_path = ?1, receipt_workspace_id = ?2
            WHERE receipt_path = ?3 OR receipt_path = ?4`,
      params: [payload.newAbsPath, targetWs, payload.oldAbsPath, oldAbsFwd],
    },
  ]);
  sdk.events.emit("expenses:changed");
}

// ─── Sandboxed User-Consented CSV File I/O ──────────────────────────────────

export async function saveExpensesCsvWithDialog(
  defaultName: string,
  csvContent: string
): Promise<boolean> {
  const res = await sdk.dialogs.saveTextFile(PLUGIN_ID, csvContent, {
    title: "Export Transactions CSV",
    defaultName,
    filters: [{ name: "CSV Spreadsheet", extensions: ["csv"] }],
  });
  return res !== null;
}

export async function openExpensesCsvWithDialog(): Promise<string | null> {
  const res = await sdk.dialogs.openTextFile(PLUGIN_ID, {
    title: "Import Transactions CSV",
    filters: [{ name: "CSV Files", extensions: ["csv"] }],
  });
  return res?.content ?? null;
}

// ─── Currency Conversion & FX Cache ─────────────────────────────────────────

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

export interface WalletBalanceSummary {
  wallet: ExpenseWallet;
  balance: number;
  totalIn: number;
  totalOut: number;
  txCount: number;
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

// ─── CSV Serialization & Parsing ────────────────────────────────────────────

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeExpensesToCsv(
  entries: ExpenseEntry[],
  wallets: ExpenseWallet[] = []
): string {
  const wMap = new Map(wallets.map((w) => [w.id, w.name]));
  const headers = [
    "date",
    "kind",
    "wallet",
    "transferToWallet",
    "title",
    "vendor",
    "category",
    "amount",
    "currency",
    "recurring",
    "tags",
    "note",
    "receiptPath",
  ];
  const lines = [headers.join(",")];
  for (const e of entries) {
    lines.push(
      [
        e.date,
        e.kind,
        wMap.get(e.walletId) ?? e.walletId,
        e.transferToWalletId ? wMap.get(e.transferToWalletId) ?? e.transferToWalletId : "",
        e.title,
        e.vendor,
        e.category,
        String(e.amount),
        e.currency,
        e.recurring,
        e.tags.join(";"),
        e.note,
        e.receiptPath,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  return lines.join("\n");
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function parseExpensesFromCsv(
  csvText: string,
  wallets: ExpenseWallet[],
  defaultWalletId: string,
  defaultWorkspaceId = "",
  defaultCurrency: ExpenseCurrency = "IDR"
): ExpenseInput[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) =>
    header.findIndex((h) => names.some((n) => h === n || h.includes(n)));

  const dateIdx = col("date", "time", "day");
  const titleIdx = col("title", "description", "memo", "name", "item");
  const amountIdx = col("amount", "price", "total", "value");
  const kindIdx = col("kind", "type");
  const walletIdx = col("wallet", "account", "payment", "method");
  const transferToIdx = col("transferto", "destination", "to_wallet");
  const vendorIdx = col("vendor", "merchant", "payee");
  const catIdx = col("category", "cat");
  const curIdx = col("currency", "curr", "ccy");
  const recIdx = col("recurring", "repeat");
  const tagsIdx = col("tags", "tag");
  const noteIdx = col("note", "notes");
  const receiptIdx = col("receipt");

  const resolveWalletId = (raw: string): string => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return defaultWalletId;
    const match = wallets.find(
      (w) => w.id.toLowerCase() === clean || w.name.toLowerCase() === clean
    );
    return match ? match.id : defaultWalletId;
  };

  const today = new Date().toISOString().slice(0, 10);
  const out: ExpenseInput[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rawAmt = amountIdx >= 0 ? r[amountIdx] ?? "" : "";
    const parsedAmt = Number(rawAmt.replace(/[^0-9.-]/g, ""));
    if (!Number.isFinite(parsedAmt) || parsedAmt === 0) continue;

    const rawKind = (kindIdx >= 0 ? r[kindIdx] ?? "" : "").trim().toLowerCase();
    const kind: ExpenseKind =
      rawKind === "transfer"
        ? "transfer"
        : rawKind === "income" ||
          rawKind === "credit" ||
          (rawKind === "" && parsedAmt > 0 && rawAmt.trim().startsWith("+"))
        ? "income"
        : "expense";

    const rawDate = (dateIdx >= 0 ? r[dateIdx] ?? "" : "").trim();
    const dateMatch = rawDate.match(/\d{4}-\d{2}-\d{2}/);
    const date = dateMatch ? dateMatch[0] : today;

    const title =
      (titleIdx >= 0 ? r[titleIdx] : "")?.trim() ||
      (vendorIdx >= 0 ? r[vendorIdx] : "")?.trim() ||
      `Imported Entry #${i}`;

    const walletId = resolveWalletId(walletIdx >= 0 ? r[walletIdx] ?? "" : "");
    if (!walletId) continue;

    const transferToWalletId =
      kind === "transfer" && transferToIdx >= 0
        ? resolveWalletId(r[transferToIdx] ?? "")
        : "";

    const currency =
      (curIdx >= 0 ? r[curIdx] : "")?.trim().toUpperCase().slice(0, 3) || defaultCurrency;

    out.push({
      workspaceId: defaultWorkspaceId,
      walletId,
      transferToWalletId,
      kind,
      amount: Math.abs(parsedAmt),
      currency,
      category:
        kind === "transfer"
          ? "Transfer"
          : (catIdx >= 0 ? r[catIdx] : "")?.trim() ||
            (kind === "income" ? "Other Income" : "Other"),
      title,
      vendor: (vendorIdx >= 0 ? r[vendorIdx] : "")?.trim() || "",
      date,
      recurring: (recIdx >= 0 ? r[recIdx] : "")?.trim() || "none",
      tags: (tagsIdx >= 0 ? r[tagsIdx] : "")
        ?.split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean),
      note: (noteIdx >= 0 ? r[noteIdx] : "")?.trim() || "",
      receiptPath: (receiptIdx >= 0 ? r[receiptIdx] : "")?.trim() || "",
    });
  }

  return out;
}
