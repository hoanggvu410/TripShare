import { describe, expect, it } from "vitest";

import { currencyFractionDigits, formatMoney } from "@/shared/money/format-money";

describe("formatMoney", () => {
  it("keeps balances above Number.MAX_SAFE_INTEGER exact", () => {
    expect(formatMoney("9999999999999999.99", "USD")).toBe("9,999,999,999,999,999.99\u00a0USD");
  });

  it("uses the Vietnamese dong symbol without rounding", () => {
    expect(formatMoney("840000", "VND")).toBe("840,000\u00a0₫");
  });
});

describe("currencyFractionDigits", () => {
  it("matches the expense precision for supported currencies", () => {
    expect(currencyFractionDigits("VND")).toBe(0);
    expect(currencyFractionDigits("JPY")).toBe(0);
    expect(currencyFractionDigits("USD")).toBe(2);
    expect(currencyFractionDigits("EUR")).toBe(2);
  });

  it("falls back to two digits for an unknown code", () => {
    expect(currencyFractionDigits("??")).toBe(2);
  });
});

describe("formatMoney in Vietnamese", () => {
  it("groups with dots and uses a decimal comma", () => {
    expect(formatMoney("1250000", "VND", "vi")).toBe("1.250.000 ₫");
    expect(formatMoney("12.50", "USD", "vi")).toBe("12,50 USD");
    expect(formatMoney("12.50", "USD", "en")).toBe("12.50 USD");
  });
});
