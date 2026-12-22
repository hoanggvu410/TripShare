import { z } from "zod";

import type { ExpenseDto } from "@/modules/expenses/domain/dto";

/** Plan 41 L1: pure helpers for the trip budget and the spending charts (browser safe, no Prisma). */

const FRACTION_DIGITS: Record<string, number> = { VND: 0, JPY: 0, USD: 2, EUR: 2 };
const BUDGET_INPUT = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/;

/** Body of PUT /api/v1/trips/[tripId]/budget: a positive decimal string, or null to clear it. */
export const tripBudgetSchema = z
  .object({ amount: z.string().trim().regex(BUDGET_INPUT).nullable() })
  .strict();

export interface TripBudgetDto {
  /** Canonical decimal string in the trip currency, or null when no budget is set. */
  amount: string | null;
}

/** Lấy số chữ số thập phân của loại tiền (mặc định 2). */
export function fractionDigitsOf(currency: string): number {
  return FRACTION_DIGITS[currency] ?? 2;
}

/** Đổi chuỗi số tiền chuẩn thành đơn vị nhỏ nhất. */
export function toMinor(amount: string, currency: string): bigint {
  const digits = fractionDigitsOf(currency);
  const negative = amount.startsWith("-");
  const [whole, fraction = ""] = (negative ? amount.slice(1) : amount).split(".");
  const value =
    BigInt(whole || "0") * 10n ** BigInt(digits) +
    BigInt(fraction.slice(0, digits).padEnd(digits, "0") || "0");
  return negative ? -value : value;
}

/** Đổi đơn vị nhỏ nhất thành chuỗi số tiền chuẩn. */
export function fromMinor(value: bigint, currency: string): string {
  const digits = fractionDigitsOf(currency);
  const negative = value < 0n;
  const text = (negative ? -value : value).toString().padStart(digits + 1, "0");
  const result = digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
  return negative ? `-${result}` : result;
}

export interface BudgetSummary {
  spent: string;
  budget: string;
  /** budget − spent; negative when over budget. */
  remaining: string;
  /** Spent as a share of the budget, 0–100+ (one decimal). */
  percent: number;
  over: boolean;
}

/** Tóm tắt ngân sách: đã chi, còn lại, phần trăm. */
export function summarizeBudget(
  budget: string,
  expenses: ExpenseDto[],
  currency: string,
): BudgetSummary {
  const budgetMinor = toMinor(budget, currency);
  const spentMinor = expenses.reduce((sum, expense) => sum + toMinor(expense.amount, currency), 0n);
  const remainingMinor = budgetMinor - spentMinor;
  const percent = budgetMinor === 0n ? 0 : Number((spentMinor * 1000n) / budgetMinor) / 10;
  return {
    spent: fromMinor(spentMinor, currency),
    budget: fromMinor(budgetMinor, currency),
    remaining: fromMinor(remainingMinor, currency),
    percent,
    over: remainingMinor < 0n,
  };
}

/** Đổi thời điểm thành ngày lịch (YYYY-MM-DD) theo múi giờ cho trước. */
export function calendarDayOf(instant: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Liệt kê các ngày từ start tới end (YYYY-MM-DD, tính cả hai đầu). */
export function daysBetween(startDate: string, endDate: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end && days.length < 366) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export interface DailySpending {
  days: Array<{ date: string; amount: string }>;
  /** Spending dated before or after the trip. */
  outside: string;
  /** Largest single day, for scaling the chart. */
  peak: string;
}

/** Cộng chi tiêu theo từng ngày của chuyến đi. */
export function dailySpending(
  expenses: ExpenseDto[],
  startDate: string,
  endDate: string,
  currency: string,
  timeZone?: string,
): DailySpending {
  const totals = new Map(daysBetween(startDate, endDate).map((day) => [day, 0n]));
  let outside = 0n;
  for (const expense of expenses) {
    const day = calendarDayOf(expense.expenseDate, timeZone);
    const minor = toMinor(expense.amount, currency);
    const current = totals.get(day);
    if (current === undefined) outside += minor;
    else totals.set(day, current + minor);
  }
  let peak = 0n;
  for (const value of totals.values()) if (value > peak) peak = value;
  return {
    days: [...totals].map(([date, value]) => ({ date, amount: fromMinor(value, currency) })),
    outside: fromMinor(outside, currency),
    peak: fromMinor(peak, currency),
  };
}

export interface MemberSpending {
  userId: string;
  /** What this person paid out of pocket. */
  paid: string;
  /** What this person consumed (their split shares). */
  share: string;
}

/** Cộng số tiền mỗi người đã trả và phần mỗi người dùng, nhiều nhất trước. */
export function memberSpending(expenses: ExpenseDto[], currency: string): MemberSpending[] {
  const paid = new Map<string, bigint>();
  const share = new Map<string, bigint>();
  for (const expense of expenses) {
    paid.set(expense.paidBy, (paid.get(expense.paidBy) ?? 0n) + toMinor(expense.amount, currency));
    for (const split of expense.splits) {
      share.set(split.userId, (share.get(split.userId) ?? 0n) + toMinor(split.amount, currency));
    }
  }
  const ids = [...new Set([...paid.keys(), ...share.keys()])];
  return ids
    .map((userId) => ({
      userId,
      paidMinor: paid.get(userId) ?? 0n,
      shareMinor: share.get(userId) ?? 0n,
    }))
    .sort((a, b) =>
      b.shareMinor !== a.shareMinor
        ? b.shareMinor > a.shareMinor
          ? 1
          : -1
        : a.userId.localeCompare(b.userId),
    )
    .map(({ userId, paidMinor, shareMinor }) => ({
      userId,
      paid: fromMinor(paidMinor, currency),
      share: fromMinor(shareMinor, currency),
    }));
}

/** Tỷ lệ phần trăm (0–100) của value so với max, dùng để vẽ cột. */
export function barPercent(value: string, max: string, currency: string): number {
  const maxMinor = toMinor(max, currency);
  if (maxMinor <= 0n) return 0;
  const ratio = Number((toMinor(value, currency) * 1000n) / maxMinor) / 10;
  return Math.max(0, Math.min(100, ratio));
}
