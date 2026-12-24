import { describe, expect, it } from "vitest";

import {
  foreignAmountFor,
  paidInSchema,
  convertForeignAmount,
  defaultForeignCurrency,
  displayRate,
  foreignAmountFits,
  foreignAmountSchema,
  foreignCurrencyDigits,
  normalizeRate,
  rateFits,
} from "@/modules/expenses/domain/foreign-amount";

describe("convertForeignAmount", () => {
  it("multiplies and rounds half up to the trip currency", () => {
    expect(convertForeignAmount("50", "26082.433176", 0)).toBe("1304122");
    expect(convertForeignAmount("12.50", "25000", 0)).toBe("312500");
    expect(convertForeignAmount("1", "0.5", 0)).toBe("1");
    expect(convertForeignAmount("1", "0.49", 0)).toBeNull();
    expect(convertForeignAmount("1000000", "0.0000383", 2)).toBe("38.30");
    expect(convertForeignAmount("3", "1.005", 2)).toBe("3.02");
    expect(convertForeignAmount("2", "3", 2)).toBe("6.00");
  });

  it("returns null for bad input or zero", () => {
    expect(convertForeignAmount("", "1", 0)).toBeNull();
    expect(convertForeignAmount("1", "abc", 0)).toBeNull();
    expect(convertForeignAmount("0", "25000", 0)).toBeNull();
    expect(convertForeignAmount("-1", "25000", 0)).toBeNull();
  });
});

describe("normalizeRate", () => {
  it("keeps 10 significant digits without an exponent", () => {
    expect(normalizeRate(26082.433176)).toBe("26082.43318");
    expect(normalizeRate(0.00003834123456)).toBe("0.00003834123456");
    expect(normalizeRate(161.686261)).toBe("161.686261");
    expect(normalizeRate(1)).toBe("1");
  });

  it("rejects non-numbers and non-positive values", () => {
    expect(normalizeRate("1")).toBeNull();
    expect(normalizeRate(0)).toBeNull();
    expect(normalizeRate(Number.NaN)).toBeNull();
    expect(normalizeRate(-2)).toBeNull();
  });
});

describe("limits", () => {
  it("checks the original amount against its currency digits", () => {
    expect(foreignAmountFits("12.50", "USD")).toBe(true);
    expect(foreignAmountFits("12.505", "USD")).toBe(false);
    expect(foreignAmountFits("1200", "JPY")).toBe(true);
    expect(foreignAmountFits("1200.5", "JPY")).toBe(false);
    expect(foreignAmountFits("0", "USD")).toBe(false);
    expect(foreignAmountFits("1", "XYZ1")).toBe(false);
  });

  it("checks the rate range", () => {
    expect(rateFits("26082.433176")).toBe(true);
    expect(rateFits("0")).toBe(false);
    expect(rateFits("0.000000000000001")).toBe(false);
    expect(rateFits("1234567890123")).toBe(false);
  });

  it("accepts only ISO currency codes", () => {
    expect(foreignCurrencyDigits("KRW")).toBe(0);
    expect(foreignCurrencyDigits("usd")).toBeNull();
    // Well-formed but not a real currency.
    expect(foreignCurrencyDigits("QQQ")).toBeNull();
    expect(
      foreignAmountSchema.safeParse({ amount: "1", currency: "THB", rate: "700" }).success,
    ).toBe(true);
    expect(foreignAmountSchema.safeParse({ amount: "1", currency: "QQ", rate: "1" }).success).toBe(
      false,
    );
  });
});

describe("display", () => {
  it("shortens a rate for reading", () => {
    expect(displayRate("26082.433176")).toBe("26082");
    expect(displayRate("34.170915")).toBe("34.17");
    expect(displayRate("0.00003834123456")).toBe("0.00003834");
  });

  it("picks a default foreign currency", () => {
    expect(defaultForeignCurrency("VND")).toBe("USD");
    expect(defaultForeignCurrency("USD")).toBe("VND");
  });
});

describe("settlement paid in another currency", () => {
  it("suggests the foreign amount for a known transfer, rounding half up", () => {
    // 1,000,000 VND at 25,000 VND per USD.
    expect(foreignAmountFor("1000000", "25000", 2)).toBe("40.00");
    // 120,000 VND at 26,082.433176: 4.6008… USD.
    expect(foreignAmountFor("120000", "26082.433176", 2)).toBe("4.60");
    // 50 USD trip paid in VND at 0.0000384 USD per VND: 1,302,083.33 → 1,302,083 VND.
    expect(foreignAmountFor("50", "0.0000384", 0)).toBe("1302083");
    // 0.25 rounds to 0: nothing to suggest.
    expect(foreignAmountFor("0.5", "2", 0)).toBeNull();
  });

  it("refuses broken input", () => {
    expect(foreignAmountFor("10", "0", 2)).toBeNull();
    expect(foreignAmountFor("abc", "1", 2)).toBeNull();
    expect(foreignAmountFor("0.01", "1000000", 2)).toBeNull();
  });

  it("validates the paid amount without a rate", () => {
    expect(paidInSchema.safeParse({ amount: "40", currency: "USD" }).success).toBe(true);
    expect(paidInSchema.safeParse({ amount: "40", currency: "USD", rate: "1" }).success).toBe(
      false,
    );
    expect(paidInSchema.safeParse({ amount: "-1", currency: "USD" }).success).toBe(false);
  });
});
