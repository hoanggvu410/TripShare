import { describe, expect, it } from "vitest";

import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import {
  calculateSettlement,
  countBaselineObligations,
} from "@/modules/expenses/domain/settlement";
import { normalizeSplits } from "@/modules/expenses/domain/splits";
import { createExpenseSchema } from "@/modules/expenses/domain/validation";

describe("M5 exact currency and split arithmetic", () => {
  it("uses the explicit precision map and rejects unknown currency", () => {
    expect(["VND", "JPY", "USD", "EUR"].map(currencyPrecision)).toEqual([0, 0, 2, 2]);
    expect(() => currencyPrecision("KWD")).toThrowError(
      expect.objectContaining({ code: "UNSUPPORTED_EXPENSE_CURRENCY", status: 422 }),
    );
  });

  it("round-trips exact minor units without binary floating-point arithmetic", () => {
    expect(decimalToMinorUnits("100.00", "VND")).toBe(100n);
    expect(decimalToMinorUnits("12.34", "USD")).toBe(1234n);
    expect(minorUnitsToDecimalString(1234n, "EUR")).toBe("12.34");
    expect(minorUnitsToDecimalString(-5n, "USD")).toBe("-0.05");
  });

  it("rejects excess precision, zero total, malformed and overflowing amounts", () => {
    for (const value of ["1.1", "-1", "abc", "10000000000000000"]) {
      expect(() => decimalToMinorUnits(value, "VND")).toThrow();
    }
    expect(() => decimalToMinorUnits("1.001", "USD")).toThrow();
    expect(() => decimalToMinorUnits("0", "USD")).toThrow();
    expect(decimalToMinorUnits("0", "USD", { allowZero: true })).toBe(0n);
  });

  it("classifies malformed request decimal text as schema validation", () => {
    expect(() =>
      createExpenseSchema.parse({
        paidBy: "payer",
        amount: "1e3",
        description: "Dinner",
        splitType: "CUSTOM",
        expenseDate: "2026-10-02T12:00:00.000Z",
        splits: [{ userId: "payer", amount: "1e3" }],
      }),
    ).toThrow();
  });

  it("allocates EQUAL VND remainder in client order", () => {
    expect(
      normalizeSplits("EQUAL", 100000n, "VND", [
        { userId: "z" },
        { userId: "a" },
        { userId: "b" },
      ]).map((split) => split.amountMinor),
    ).toEqual([33334n, 33333n, 33333n]);
  });

  it("supports EQUAL cents and zero-valued individual splits", () => {
    expect(
      normalizeSplits("EQUAL", 1n, "USD", [{ userId: "b" }, { userId: "a" }, { userId: "c" }]).map(
        (split) => split.amountMinor,
      ),
    ).toEqual([1n, 0n, 0n]);
  });

  it("requires exact PERCENTAGE 100 and allocates largest fractional remainder", () => {
    expect(() =>
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "a", percentage: 49.99 },
        { userId: "b", percentage: 49.99 },
      ]),
    ).toThrow();
    expect(
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "a", percentage: 33.33 },
        { userId: "b", percentage: 33.34 },
        { userId: "c", percentage: 33.33 },
      ]).map((split) => split.amountMinor),
    ).toEqual([0n, 1n, 0n]);
  });

  it("breaks equal PERCENTAGE fractional remainders by userId ASC", () => {
    expect(
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "z", percentage: 50 },
        { userId: "a", percentage: 50 },
      ]).map((split) => split.amountMinor),
    ).toEqual([0n, 1n]);
  });

  it("keeps large PERCENTAGE shares exact at the Decimal(20,4) limit", () => {
    expect(
      normalizeSplits("PERCENTAGE", 999999999999999999n, "USD", [
        { userId: "z", percentage: 50 },
        { userId: "a", percentage: 50 },
      ]).map((split) => split.amountMinor),
    ).toEqual([499999999999999999n, 500000000000000000n]);
  });

  it("validates CUSTOM exact totals, duplicate and empty participants", () => {
    expect(
      normalizeSplits("CUSTOM", 100n, "VND", [
        { userId: "a", amount: "100" },
        { userId: "b", amount: "0" },
      ]).map((split) => split.amountMinor),
    ).toEqual([100n, 0n]);
    expect(() => normalizeSplits("CUSTOM", 100n, "VND", [{ userId: "a", amount: "99" }])).toThrow();
    expect(() => normalizeSplits("EQUAL", 1n, "VND", [])).toThrow();
    expect(() => normalizeSplits("EQUAL", 1n, "VND", [{ userId: "a" }, { userId: "a" }])).toThrow();
  });
});

describe("M5 live settlement", () => {
  it("includes zero/current and historical IDs with correct signed balances", () => {
    const result = calculateSettlement(
      "VND",
      ["payer", "current"],
      [
        {
          paidBy: "payer",
          amount: "100",
          splits: [{ userId: "historical", amount: "100" }],
        },
      ],
    );
    expect(result.balances).toEqual([
      { userId: "current", balance: "0" },
      { userId: "historical", balance: "-100" },
      { userId: "payer", balance: "100" },
    ]);
    expect(result.transfers).toEqual([
      { fromUserId: "historical", toUserId: "payer", amount: "100" },
    ]);
  });

  it("does not create a self-paid obligation or transfer", () => {
    const expenses = [{ paidBy: "a", amount: "10.00", splits: [{ userId: "a", amount: "10.00" }] }];
    expect(countBaselineObligations(expenses)).toBe(0);
    expect(calculateSettlement("USD", ["a"], expenses).transfers).toEqual([]);
  });

  it("uses largest debtor/creditor and independent userId ASC ties", () => {
    const expenses = [
      { paidBy: "z", amount: "10", splits: [{ userId: "d", amount: "10" }] },
      { paidBy: "a", amount: "10", splits: [{ userId: "b", amount: "10" }] },
    ];
    expect(calculateSettlement("VND", [], expenses).transfers).toEqual([
      { fromUserId: "b", toUserId: "a", amount: "10" },
      { fromUserId: "d", toUserId: "z", amount: "10" },
    ]);
    expect(calculateSettlement("VND", [], [...expenses].reverse()).transfers).toEqual(
      calculateSettlement("VND", [], expenses).transfers,
    );
  });

  it("fails closed when persisted split amounts do not conserve the total", () => {
    expect(() =>
      calculateSettlement(
        "VND",
        [],
        [{ paidBy: "a", amount: "100", splits: [{ userId: "b", amount: "99" }] }],
      ),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ACCOUNTING_STATE" }));
  });
});
