import { describe, expect, it } from "vitest";

import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import { buildExpenseCsv, csvCell } from "@/modules/expenses/domain/expense-csv";

const labels = {
  date: "Date",
  description: "Description",
  category: "Category",
  paidBy: "Paid by",
  amount: "Amount",
  currency: "Currency",
  split: "Split",
  originalAmount: "Original amount",
  originalCurrency: "Original currency",
  rate: "Rate",
  splitModes: { EQUAL: "Equally", PERCENTAGE: "By percentage", CUSTOM: "By amount" },
  share: (name: string) => `${name}'s share`,
};

/** Tạo khoản chi mẫu. */
function expense(overrides: Partial<ExpenseDto>): ExpenseDto {
  return {
    id: "e1",
    tripId: "t1",
    paidBy: "u1",
    createdBy: "u1",
    amount: "100000",
    description: "Phở",
    category: "Food",
    splitType: "EQUAL",
    original: null,
    expenseDate: "2026-12-12T02:00:00.000Z",
    createdAt: "2026-12-12T02:00:00.000Z",
    splits: [
      { userId: "u1", amount: "50000", percentage: null },
      { userId: "u2", amount: "50000", percentage: null },
    ],
    ...overrides,
  };
}

describe("csvCell", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("stops spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("=a,b")).toBe('"\'=a,b"');
  });
});

describe("buildExpenseCsv", () => {
  it("writes a BOM, a header with one share column per person, oldest first, CRLF", () => {
    const csv = buildExpenseCsv({
      expenses: [
        expense({
          id: "e2",
          expenseDate: "2026-12-13T02:00:00.000Z",
          description: "Taxi, sân bay",
          category: null,
          paidBy: "u2",
          splitType: "CUSTOM",
          original: { amount: "4.00", currency: "USD", rate: "25000" },
          splits: [
            { userId: "u2", amount: "30000", percentage: null },
            { userId: "u3", amount: "70000", percentage: null },
          ],
        }),
        expense({}),
      ],
      names: { u2: "Mai", u1: "Linh", u9: "Nobody" },
      currency: "VND",
      labels,
      formatDate: (iso) => iso.slice(0, 10),
      categoryLabel: (category) => (category === "Food" ? "Ăn uống" : category),
      unknownName: "Former member",
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "Date,Description,Category,Paid by,Amount,Currency,Split,Original amount,Original currency,Rate,Mai's share,Linh's share,Former member's share",
      "2026-12-12,Phở,Ăn uống,Linh,100000,VND,Equally,,,,50000,50000,",
      '2026-12-13,"Taxi, sân bay",,Mai,100000,VND,By amount,4.00,USD,25000,30000,,70000',
      "",
    ]);
  });

  it("is only a header when there are no expenses", () => {
    const csv = buildExpenseCsv({
      expenses: [],
      names: { u1: "Linh" },
      currency: "USD",
      labels,
      formatDate: (iso) => iso,
      categoryLabel: (category) => category,
      unknownName: "?",
    });
    expect(csv).toBe(
      "\uFEFFDate,Description,Category,Paid by,Amount,Currency,Split,Original amount,Original currency,Rate\r\n",
    );
  });
});
