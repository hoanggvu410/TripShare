import { describe, expect, it } from "vitest";

import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import {
  barPercent,
  dailySpending,
  daysBetween,
  fromMinor,
  memberSpending,
  summarizeBudget,
  toMinor,
  tripBudgetSchema,
} from "@/modules/expenses/domain/spending-insights";

// Tạo khoản chi mẫu cho test.
function expense(
  amount: string,
  expenseDate: string,
  paidBy: string,
  splits: Array<[string, string]>,
): ExpenseDto {
  return {
    id: `${amount}-${expenseDate}`,
    tripId: "trip",
    paidBy,
    createdBy: paidBy,
    amount,
    description: "x",
    category: null,
    splitType: "CUSTOM",
    original: null,
    expenseDate,
    createdAt: expenseDate,
    splits: splits.map(([userId, value]) => ({ userId, amount: value, percentage: null })),
  };
}

describe("spending insights", () => {
  it("converts amounts to and from minor units per currency", () => {
    expect(toMinor("12.5", "USD")).toBe(1250n);
    expect(toMinor("1200000", "VND")).toBe(1200000n);
    expect(fromMinor(1250n, "USD")).toBe("12.50");
    expect(fromMinor(-5n, "USD")).toBe("-0.05");
  });

  it("summarizes a budget, including going over it", () => {
    const list = [expense("600000", "2027-05-01T03:00:00Z", "a", [["a", "600000"]])];
    expect(summarizeBudget("1000000", list, "VND")).toEqual({
      spent: "600000",
      budget: "1000000",
      remaining: "400000",
      percent: 60,
      over: false,
    });
    const over = summarizeBudget("500000", list, "VND");
    expect(over).toMatchObject({ remaining: "-100000", percent: 120, over: true });
  });

  it("groups spending by trip day and keeps other days apart", () => {
    const list = [
      expense("100", "2027-05-01T03:00:00Z", "a", [["a", "100"]]),
      expense("50", "2027-05-01T10:00:00Z", "a", [["a", "50"]]),
      expense("70", "2027-05-03T10:00:00Z", "b", [["b", "70"]]),
      expense("30", "2027-04-20T10:00:00Z", "b", [["b", "30"]]),
    ];
    expect(dailySpending(list, "2027-05-01", "2027-05-03", "VND", "UTC")).toEqual({
      days: [
        { date: "2027-05-01", amount: "150" },
        { date: "2027-05-02", amount: "0" },
        { date: "2027-05-03", amount: "70" },
      ],
      outside: "30",
      peak: "150",
    });
  });

  it("uses the given time zone for the calendar day", () => {
    const list = [expense("10", "2027-05-01T20:00:00Z", "a", [["a", "10"]])];
    const vietnam = dailySpending(list, "2027-05-01", "2027-05-02", "VND", "Asia/Ho_Chi_Minh");
    expect(vietnam.days.map((day) => day.amount)).toEqual(["0", "10"]);
  });

  it("sums what each person paid and consumed, biggest share first", () => {
    const list = [
      expense("90", "2027-05-01T03:00:00Z", "a", [
        ["a", "30"],
        ["b", "60"],
      ]),
      expense("10", "2027-05-01T03:00:00Z", "b", [["b", "10"]]),
    ];
    expect(memberSpending(list, "VND")).toEqual([
      { userId: "b", paid: "10", share: "70" },
      { userId: "a", paid: "90", share: "30" },
    ]);
  });

  it("caps bar widths and lists days inclusively", () => {
    expect(barPercent("50", "200", "VND")).toBe(25);
    expect(barPercent("300", "200", "VND")).toBe(100);
    expect(barPercent("1", "0", "VND")).toBe(0);
    expect(daysBetween("2027-02-27", "2027-03-01")).toEqual([
      "2027-02-27",
      "2027-02-28",
      "2027-03-01",
    ]);
  });

  it("validates the budget body", () => {
    expect(tripBudgetSchema.safeParse({ amount: "1500000" }).success).toBe(true);
    expect(tripBudgetSchema.safeParse({ amount: null }).success).toBe(true);
    expect(tripBudgetSchema.safeParse({ amount: "-1" }).success).toBe(false);
    expect(tripBudgetSchema.safeParse({ amount: "1e9" }).success).toBe(false);
    expect(tripBudgetSchema.safeParse({ amount: "1", extra: 1 }).success).toBe(false);
  });
});
