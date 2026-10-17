import { describe, expect, it } from "vitest";

import { formatMoney } from "@/shared/money/format-money";

describe("formatMoney", () => {
  it("keeps balances above Number.MAX_SAFE_INTEGER exact", () => {
    expect(formatMoney("9999999999999999.99", "USD")).toBe("9.999.999.999.999.999,99\u00a0USD");
  });

  it("uses the Vietnamese dong symbol without rounding", () => {
    expect(formatMoney("840000", "VND")).toBe("840.000\u00a0₫");
  });
});
