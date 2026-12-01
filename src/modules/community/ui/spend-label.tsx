// Wave I (plan 38 §4.3): labels for the group size and the spend of a public plan. Pure display
// helpers, safe in Server and Client Components. Amounts are rounded estimates ("~₫1.2M"); the
// exact figures stay in Expenses, which is why `shared/money` is not used here.
import type { PublicPlanSpendDto, PublicPlanSpendTier } from "@/modules/community/domain/dto";
import type { PeopleFilter, SpendFilter } from "@/modules/community/domain/spend";

/** I-D1 tier names, shared by the detail page, the Publish form and the Explore filter. */
export const SPEND_TIER_LABELS: Readonly<Record<PublicPlanSpendTier, string>> = {
  LOW: "Budget",
  MEDIUM: "Mid-range",
  HIGH: "Premium",
};

/** Explore "Budget" filter chips (query key `spend`). */
export const SPEND_FILTER_LABELS: Readonly<Record<SpendFilter, string>> = {
  low: SPEND_TIER_LABELS.LOW,
  medium: SPEND_TIER_LABELS.MEDIUM,
  high: SPEND_TIER_LABELS.HIGH,
};

/** Explore "People" filter chips (query key `people`), I-D4. */
export const PEOPLE_FILTER_LABELS: Readonly<Record<PeopleFilter, string>> = {
  "1": "Solo",
  "2": "2",
  "3-5": "3–5",
  "6+": "6+",
};

/** Spelled out for the active-filter row and screen readers: "Solo", "3–5 people". */
export function peopleFilterDescription(filter: PeopleFilter): string {
  return filter === "1" ? "Solo" : `${PEOPLE_FILTER_LABELS[filter]} people`;
}

/** "1 person" / "4 people". */
export function groupSizeLabel(groupSize: number): string {
  return `${groupSize} ${groupSize === 1 ? "person" : "people"}`;
}

/**
 * A decimal amount in a short form with its currency: "₫1.2M", "₫850K", "$62.6". One fraction
 * digit at most, so "₫18.4M" keeps its tenth (compact notation alone would round it to "₫18M").
 */
export function formatCompactMoney(amount: string, currency: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    // A code Intl does not accept: number first, then the code, as in "1.2M XYZ".
    const compact = new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
    return `${compact} ${currency}`;
  }
}

/** "~₫1.2M per person/day". */
export function perPersonPerDayLabel(spend: PublicPlanSpendDto): string {
  return `~${formatCompactMoney(spend.perPersonPerDay, spend.currency)} per person/day`;
}

/** "Total ₫18.4M · ~₫1.2M per person/day". */
export function spendTotalLabel(spend: PublicPlanSpendDto): string {
  return `Total ${formatCompactMoney(spend.total, spend.currency)} · ${perPersonPerDayLabel(spend)}`;
}

/**
 * The card line: "4 people · ~₫1.2M per person/day", "4 people" without spend, or `null` when the
 * plan has neither. A `null` tier still shows its amount (I-D2); it only cannot be filtered.
 */
export function planCardSpendLine(
  groupSize: number | null,
  spend: PublicPlanSpendDto | null,
): string | null {
  const parts = [
    groupSize !== null && groupSize > 0 ? groupSizeLabel(groupSize) : null,
    spend ? perPersonPerDayLabel(spend) : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(" · ") : null;
}
