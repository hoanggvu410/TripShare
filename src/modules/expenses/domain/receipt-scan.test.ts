import { describe, expect, it } from "vitest";

import {
  knownCurrencyFractionDigits,
  normalizeReceiptAmount,
  normalizeReceiptDate,
  parseAiReceipt,
} from "@/modules/expenses/domain/receipt-scan";

const FULL = {
  amount: "1250000",
  currency: "VND",
  description: "  Phở   Thìn  ",
  date: "2026-12-13",
  category: "Food",
};

describe("parseAiReceipt", () => {
  it("normalizes a full VND reply for a VND trip", () => {
    expect(parseAiReceipt(FULL, "VND")).toEqual({
      ok: true,
      readable: true,
      receipt: {
        amount: "1250000",
        receiptCurrency: "VND",
        currencyMatches: true,
        description: "Phở Thìn",
        date: "2026-12-13",
        category: "Food",
      },
    });
  });

  it("assumes the trip currency when the receipt shows none", () => {
    const parsed = parseAiReceipt({ ...FULL, currency: null, amount: "12.5" }, "USD");
    expect(parsed).toMatchObject({
      ok: true,
      receipt: { amount: "12.50", receiptCurrency: null, currencyMatches: true },
    });
  });

  it("flags another currency and rounds to that currency", () => {
    const parsed = parseAiReceipt({ ...FULL, currency: "usd", amount: "12.345" }, "VND");
    expect(parsed).toMatchObject({
      ok: true,
      receipt: { amount: "12.35", receiptCurrency: "USD", currencyMatches: false },
    });
  });

  it("turns wrong fields into null instead of failing", () => {
    const parsed = parseAiReceipt(
      {
        amount: "1.250.000",
        currency: "đồng",
        description: "",
        date: "13/12/2026",
        category: "Dining",
      },
      "VND",
    );
    expect(parsed).toEqual({
      ok: true,
      readable: false,
      receipt: {
        amount: null,
        receiptCurrency: null,
        currencyMatches: true,
        description: null,
        date: null,
        category: null,
      },
    });
  });

  it("asks again when the reply is not an object with the five keys", () => {
    expect(parseAiReceipt(null, "VND")).toMatchObject({ ok: false });
    expect(parseAiReceipt([], "VND")).toMatchObject({ ok: false });
    expect(parseAiReceipt({ amount: "1" }, "VND")).toMatchObject({ ok: false });
  });

  it("cuts a long description to 80 characters", () => {
    const parsed = parseAiReceipt({ ...FULL, description: "á".repeat(120) }, "VND");
    expect(parsed.ok && parsed.receipt.description).toHaveLength(80);
  });
});

describe("helpers", () => {
  it("knows fraction digits of real currencies only", () => {
    expect(knownCurrencyFractionDigits("VND")).toBe(0);
    expect(knownCurrencyFractionDigits("USD")).toBe(2);
    expect(knownCurrencyFractionDigits("vnd")).toBeNull();
    expect(knownCurrencyFractionDigits("XYZW")).toBeNull();
  });

  it("accepts positive decimal amounts only", () => {
    expect(normalizeReceiptAmount(45000, 0)).toBe("45000");
    expect(normalizeReceiptAmount("45000.4", 0)).toBe("45000");
    expect(normalizeReceiptAmount("0", 0)).toBeNull();
    expect(normalizeReceiptAmount("0.001", 2)).toBeNull();
    expect(normalizeReceiptAmount("-5", 0)).toBeNull();
    expect(normalizeReceiptAmount("1e5", 0)).toBeNull();
  });

  it("accepts real calendar dates only", () => {
    expect(normalizeReceiptDate("2026-02-28")).toBe("2026-02-28");
    expect(normalizeReceiptDate("2026-02-30")).toBeNull();
    expect(normalizeReceiptDate("1999-01-01")).toBeNull();
    expect(normalizeReceiptDate(20261213)).toBeNull();
  });
});
