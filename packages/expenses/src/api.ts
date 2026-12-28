import { generateId } from "@aterves/plugin-sdk";
import {
  db,
  ensureSchema,
  normalizeKind,
  nowUnix,
  rowToBudget,
  rowToExpense,
  rowToWallet,
  sdk,
} from "./db";
import type {
  ExpenseBudget,
  ExpenseEntry,
  ExpenseInput,
  ExpenseWallet,
  UpsertBudgetInput,
  WalletInput,
} from "./types";

// Re-export split submodules so existing imports continue to work seamlessly.
export * from "./types";
export * from "./preferences";
export * from "./fx";
export * from "./csv";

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
