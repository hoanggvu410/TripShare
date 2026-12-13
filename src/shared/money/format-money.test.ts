import { describe, expect, it } from "vitest";

import {
  compactVietnameseNumber,
  currencyFractionDigits,
  formatMoney,
} from "@/shared/money/format-money";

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

describe("compactVietnameseNumber", () => {
  it("spells out nghìn, triệu and tỷ with a decimal comma", () => {
    expect(compactVietnameseNumber(850_000)).toBe("850\u00a0nghìn");
    expect(compactVietnameseNumber(1_234_567)).toBe("1,2\u00a0triệu");
    expect(compactVietnameseNumber(18_400_000)).toBe("18,4\u00a0triệu");
    expect(compactVietnameseNumber(3_500_000_000)).toBe("3,5\u00a0tỷ");
  });

  it("keeps small numbers whole and promotes a value that rounds up to the next unit", () => {
    expect(compactVietnameseNumber(999)).toBe("999");
    expect(compactVietnameseNumber(1_000)).toBe("1\u00a0nghìn");
    expect(compactVietnameseNumber(999_960)).toBe("1\u00a0triệu");
    expect(compactVietnameseNumber(2_000_000)).toBe("2\u00a0triệu");
    expect(compactVietnameseNumber(-1_500_000)).toBe("-1,5\u00a0triệu");
  });
});
