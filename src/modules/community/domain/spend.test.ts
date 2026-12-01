import { describe, expect, it } from "vitest";

import {
  PEOPLE_FILTERS,
  perPersonPerDayMinor,
  SPEND_FILTERS,
  SPEND_RATES_TO_VND,
  SPEND_TIER_THRESHOLDS_VND,
  spendTierFor,
} from "@/modules/community/domain/spend";
import {
  publicPlanListQuerySchema,
  publishPlanSchema,
} from "@/modules/community/domain/validation";
import { currencyFractionDigits } from "@/shared/money/format-money";

describe("public plan spend tiers (plan 38 I-D1, I-D2)", () => {
  it("uses the frozen VND thresholds, MEDIUM including both bounds", () => {
    expect(SPEND_TIER_THRESHOLDS_VND).toEqual({ lowBelow: 800_000, highAbove: 2_500_000 });
    expect(spendTierFor("VND", 799_999n)).toBe("LOW");
    expect(spendTierFor("VND", 800_000n)).toBe("MEDIUM");
    expect(spendTierFor("VND", 2_500_000n)).toBe("MEDIUM");
    expect(spendTierFor("VND", 2_500_001n)).toBe("HIGH");
    expect(spendTierFor("VND", 0n)).toBe("LOW");
  });

  it("converts USD minor units (cents) at 26,000 VND per dollar", () => {
    // 800,000 / 26,000 = 30.769… USD: 30.76 is LOW, 30.77 is MEDIUM.
    expect(spendTierFor("USD", 3_076n)).toBe("LOW");
    expect(spendTierFor("USD", 3_077n)).toBe("MEDIUM");
    // 2,500,000 / 26,000 = 96.153… USD: 96.15 is MEDIUM, 96.16 is HIGH.
    expect(spendTierFor("USD", 9_615n)).toBe("MEDIUM");
    expect(spendTierFor("USD", 9_616n)).toBe("HIGH");
  });

  it("handles zero-decimal and fractional rates exactly", () => {
    // JPY: 0 digits, 170 VND per yen; 800,000 / 170 = 4,705.88…
    expect(spendTierFor("JPY", 4_705n)).toBe("LOW");
    expect(spendTierFor("JPY", 4_706n)).toBe("MEDIUM");
    // IDR: 1.6 VND per rupiah; 500,000 IDR = exactly 800,000 VND (digits as Intl reports them).
    const idrUnit = 10n ** BigInt(currencyFractionDigits("IDR"));
    expect(spendTierFor("IDR", 500_000n * idrUnit - 1n)).toBe("LOW");
    expect(spendTierFor("IDR", 500_000n * idrUnit)).toBe("MEDIUM");
  });

  it("returns a null tier for a currency missing from the rate table", () => {
    expect(SPEND_RATES_TO_VND.CHF).toBeUndefined();
    expect(spendTierFor("CHF", 1_000_000n)).toBeNull();
    expect(spendTierFor("constructor", 1n)).toBeNull();
  });

  it("keeps the 14 rates of plan 38 §4.1", () => {
    expect(SPEND_RATES_TO_VND).toEqual({
      VND: 1,
      USD: 26_000,
      EUR: 28_000,
      GBP: 33_000,
      JPY: 170,
      KRW: 18,
      CNY: 3_600,
      THB: 750,
      SGD: 19_500,
      MYR: 5_800,
      AUD: 17_000,
      TWD: 800,
      HKD: 3_300,
      IDR: 1.6,
    });
  });
});

describe("perPersonPerDayMinor", () => {
  it("divides by people and days, rounding down", () => {
    expect(perPersonPerDayMinor(10_000_000n, 3, 3)).toBe(1_111_111n);
    expect(perPersonPerDayMinor(5n, 2, 1)).toBe(2n);
    expect(perPersonPerDayMinor(0n, 1, 1)).toBe(0n);
  });

  it("returns null when group size or days is below 1", () => {
    expect(perPersonPerDayMinor(1_000n, 0, 3)).toBeNull();
    expect(perPersonPerDayMinor(1_000n, 2, 0)).toBeNull();
    expect(perPersonPerDayMinor(1_000n, -1, 3)).toBeNull();
    expect(perPersonPerDayMinor(1_000n, 1.5, 3)).toBeNull();
  });
});

describe("Wave I validation keys", () => {
  it("lists the frozen filter values", () => {
    expect(PEOPLE_FILTERS).toEqual(["1", "2", "3-5", "6+"]);
    expect(SPEND_FILTERS).toEqual(["low", "medium", "high"]);
  });

  it("defaults showSpend to true and still accepts an old body", () => {
    const old = publishPlanSchema.parse({ title: "T", destination: "D" });
    expect(old.showSpend).toBe(true);
    expect(publishPlanSchema.parse({ title: "T", destination: "D", showSpend: false })).toEqual({
      title: "T",
      description: null,
      destination: "D",
      showSpend: false,
    });
    expect(
      publishPlanSchema.safeParse({ title: "T", destination: "D", showSpend: "no" }).success,
    ).toBe(false);
    expect(publishPlanSchema.safeParse({ title: "T", destination: "D", extra: 1 }).success).toBe(
      false,
    );
  });

  it("accepts the people and spend filters and rejects other values", () => {
    expect(publicPlanListQuerySchema.parse({ people: "3-5", spend: "medium" })).toMatchObject({
      people: "3-5",
      spend: "medium",
    });
    expect(publicPlanListQuerySchema.parse({ people: "6+" }).people).toBe("6+");
    expect(publicPlanListQuerySchema.safeParse({ people: "4" }).success).toBe(false);
    expect(publicPlanListQuerySchema.safeParse({ spend: "LOW" }).success).toBe(false);
  });
});
