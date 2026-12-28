import { sdk } from "./db";
import {
  EXPENSE_PLUGIN_ID,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseInput,
  type ExpenseKind,
  type ExpenseWallet,
} from "./types";

export async function saveExpensesCsvWithDialog(
  defaultName: string,
  csvContent: string
): Promise<boolean> {
  const res = await sdk.dialogs.saveTextFile(EXPENSE_PLUGIN_ID, csvContent, {
    title: "Export Transactions CSV",
    defaultName,
    filters: [{ name: "CSV Spreadsheet", extensions: ["csv"] }],
  });
  return res !== null;
}

export async function openExpensesCsvWithDialog(): Promise<string | null> {
  const res = await sdk.dialogs.openTextFile(EXPENSE_PLUGIN_ID, {
    title: "Import Transactions CSV",
    filters: [{ name: "CSV Files", extensions: ["csv"] }],
  });
  return res?.content ?? null;
}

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
