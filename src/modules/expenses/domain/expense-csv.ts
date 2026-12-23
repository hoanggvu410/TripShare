// Expense export (2026-12-13): the Expenses list as a CSV file for Excel or Google Sheets. Built in
// the browser from the list the member already sees, so nothing new leaves the server.
import type { ExpenseDto } from "@/modules/expenses/domain/dto";

export interface ExpenseCsvLabels {
  date: string;
  description: string;
  category: string;
  paidBy: string;
  amount: string;
  currency: string;
  split: string;
  /** Plan 41 L17: what was paid in another currency, blank otherwise. */
  originalAmount: string;
  originalCurrency: string;
  rate: string;
  splitModes: Record<ExpenseDto["splitType"], string>;
  /** Header of one person's share column. */
  share: (name: string) => string;
}

export interface ExpenseCsvInput {
  expenses: ExpenseDto[];
  /** userId → display name; its order decides the order of the share columns. */
  names: Record<string, string>;
  currency: string;
  labels: ExpenseCsvLabels;
  /** ISO instant → text in the reader's own time zone, e.g. "2026-12-13 09:30". */
  formatDate: (iso: string) => string;
  categoryLabel: (category: string) => string;
  /** Name for an id missing from `names`. */
  unknownName: string;
}

// A cell starting with one of these is run as a formula by spreadsheet apps (CSV injection).
const FORMULA_START = /^[=+\-@\t\r]/;

/** Thoát một ô CSV: chặn công thức và bọc ngoặc kép khi cần. */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Tạo nội dung file CSV của danh sách khoản chi, cũ nhất trước. */
export function buildExpenseCsv(input: ExpenseCsvInput): string {
  const { labels, names } = input;
  const expenses = [...input.expenses].sort(
    (a, b) =>
      a.expenseDate.localeCompare(b.expenseDate) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
  const referenced = new Set(
    expenses.flatMap((expense) => [expense.paidBy, ...expense.splits.map((s) => s.userId)]),
  );
  const people = [
    ...Object.keys(names).filter((id) => referenced.has(id)),
    ...[...referenced].filter((id) => !(id in names)),
  ];
  /** Tên hiển thị của một người, hoặc chữ "không rõ" khi đã rời chuyến. */
  const nameOf = (id: string) => names[id] ?? input.unknownName;

  const header = [
    labels.date,
    labels.description,
    labels.category,
    labels.paidBy,
    labels.amount,
    labels.currency,
    labels.split,
    labels.originalAmount,
    labels.originalCurrency,
    labels.rate,
    ...people.map((id) => labels.share(nameOf(id))),
  ];
  const rows = expenses.map((expense) => {
    const shares = new Map(expense.splits.map((split) => [split.userId, split.amount]));
    return [
      input.formatDate(expense.expenseDate),
      expense.description,
      expense.category ? input.categoryLabel(expense.category) : "",
      nameOf(expense.paidBy),
      expense.amount,
      input.currency,
      labels.splitModes[expense.splitType],
      expense.original?.amount ?? "",
      expense.original?.currency ?? "",
      expense.original?.rate ?? "",
      ...people.map((id) => shares.get(id) ?? ""),
    ];
  });
  // BOM so Excel opens UTF-8 (Vietnamese) text correctly; CRLF as RFC 4180 asks.
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
