import { describe, expect, it } from "vitest";

import type { PublicPlanSpendDto } from "@/modules/community/domain/dto";
import { PEOPLE_FILTERS, SPEND_FILTERS } from "@/modules/community/domain/spend";
import {
  formatCompactCount,
  formatCompactMoney,
  groupSizeLabel,
  PEOPLE_FILTER_LABELS,
  peopleFilterDescription,
  peopleFilterLabel,
  perPersonPerDayLabel,
  planCardSpendLine,
  SPEND_FILTER_LABELS,
  spendFilterLabel,
  spendTierLabel,
  SPEND_TIER_LABELS,
  spendTotalLabel,
} from "@/modules/community/ui/spend-label";

const vndSpend: PublicPlanSpendDto = {
  tier: "MEDIUM",
  currency: "VND",
  total: "18400000",
  perPersonPerDay: "1234567",
};

describe("spend labels (Wave I)", () => {
  it("formats amounts in a compact form with one fraction digit at most", () => {
    expect(formatCompactMoney("1234567", "VND")).toBe("₫1.2M");
    expect(formatCompactMoney("18400000", "VND")).toBe("₫18.4M");
    expect(formatCompactMoney("850000", "VND")).toBe("₫850K");
    expect(formatCompactMoney("999", "VND")).toBe("₫999");
    expect(formatCompactMoney("62.62", "USD")).toBe("$62.6");
    expect(formatCompactMoney("1234567", "JPY")).toBe("¥1.2M");
  });

  it("keeps a currency without a symbol readable and never throws on a bad code", () => {
    expect(formatCompactMoney("5000", "CHF")).toMatch(/^CHF\s5K$/);
    expect(formatCompactMoney("1234567", "usd1")).toBe("1.2M usd1");
    expect(formatCompactMoney("not-a-number", "VND")).toBe("not-a-number VND");
  });

  it("builds the card line from group size and spend", () => {
    expect(planCardSpendLine(4, vndSpend)).toBe("4 people · ~₫1.2M per person/day");
    expect(planCardSpendLine(4, null)).toBe("4 people");
    expect(planCardSpendLine(1, null)).toBe("1 person");
    expect(planCardSpendLine(null, vndSpend)).toBe("~₫1.2M per person/day");
    expect(planCardSpendLine(null, null)).toBeNull();
    expect(planCardSpendLine(0, null)).toBeNull();
  });

  it("shows the amount of a currency without a tier (I-D2)", () => {
    const chf: PublicPlanSpendDto = {
      tier: null,
      currency: "CHF",
      total: "900.00",
      perPersonPerDay: "75.00",
    };
    expect(perPersonPerDayLabel(chf)).toMatch(/^~CHF\s75 per person\/day$/);
    expect(planCardSpendLine(3, chf)).toMatch(/^3 people · ~CHF\s75 per person\/day$/);
  });

  it("writes the detail total line", () => {
    expect(spendTotalLabel(vndSpend)).toBe("Total ₫18.4M · ~₫1.2M per person/day");
  });

  it("names every tier, filter value and group size", () => {
    expect(SPEND_TIER_LABELS).toEqual({ LOW: "Budget", MEDIUM: "Mid-range", HIGH: "Premium" });
    expect(SPEND_FILTERS.map((value) => SPEND_FILTER_LABELS[value])).toEqual([
      "Budget",
      "Mid-range",
      "Premium",
    ]);
    expect(PEOPLE_FILTERS.map((value) => PEOPLE_FILTER_LABELS[value])).toEqual([
      "Solo",
      "2",
      "3–5",
      "6+",
    ]);
    expect(PEOPLE_FILTERS.map((filter) => peopleFilterDescription(filter))).toEqual([
      "Solo",
      "2 people",
      "3–5 people",
      "6+ people",
    ]);
    expect(groupSizeLabel(1)).toBe("1 person");
    expect(groupSizeLabel(6)).toBe("6 people");
  });
});

describe("spend labels in Vietnamese (Wave J)", () => {
  it("names tiers, filters and group sizes with the glossary terms", () => {
    expect(spendTierLabel("LOW", "vi")).toBe("Tiết kiệm");
    expect(SPEND_FILTERS.map((value) => spendFilterLabel(value, "vi"))).toEqual([
      "Tiết kiệm",
      "Vừa phải",
      "Cao cấp",
    ]);
    expect(PEOPLE_FILTERS.map((value) => peopleFilterLabel(value, "vi"))).toEqual([
      "Một mình",
      "2",
      "3–5",
      "6+",
    ]);
    expect(PEOPLE_FILTERS.map((value) => peopleFilterDescription(value, "vi"))).toEqual([
      "Một mình",
      "2 người",
      "3–5 người",
      "6+ người",
    ]);
    expect(groupSizeLabel(1, "vi")).toBe("1 người");
  });

  it("formats amounts and counts with the vi-VN compact form", () => {
    expect(formatCompactMoney("1234567", "VND", "vi")).toBe("1,2 Tr ₫");
    expect(perPersonPerDayLabel(vndSpend, "vi")).toBe("~1,2 Tr ₫/người/ngày");
    expect(spendTotalLabel(vndSpend, "vi")).toBe("Tổng 18,4 Tr ₫ · ~1,2 Tr ₫/người/ngày");
    expect(planCardSpendLine(4, vndSpend, "vi")).toBe("4 người · ~1,2 Tr ₫/người/ngày");
    expect(formatCompactCount(1200, "vi")).toBe("1,2 N");
    expect(formatCompactCount(1200)).toBe("1.2K");
  });
});
