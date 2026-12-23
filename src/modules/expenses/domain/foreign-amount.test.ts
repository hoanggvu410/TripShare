import { describe, expect, it } from "vitest";

import {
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
