// Wave I (plan 38 §4.3): labels for the group size and the spend of a public plan. Pure display
// helpers, safe in Server and Client Components. Amounts are rounded estimates ("~₫1.2M"); the
// exact figures stay in Expenses, which is why `shared/money` is not used here.
// Wave J (plan 39): every helper takes an optional trailing `locale` (default "en", output unchanged).
import type { PublicPlanSpendDto, PublicPlanSpendTier } from "@/modules/community/domain/dto";
import type { PeopleFilter, SpendFilter } from "@/modules/community/domain/spend";
import { communityMessages } from "@/modules/community/ui/messages";
import { INTL_LOCALE, isLocale, type Locale } from "@/shared/i18n/locales";

// Callers may pass these helpers straight to `Array.map`, where the index lands in `locale`.
function messagesFor(locale: Locale) {
  return communityMessages[isLocale(locale) ? locale : "en"];
}

function intlLocale(locale: Locale) {
  return INTL_LOCALE[isLocale(locale) ? locale : "en"];
}

/** I-D1 tier names, shared by the detail page, the Publish form and the Explore filter. */
export const SPEND_TIER_LABELS: Readonly<Record<PublicPlanSpendTier, string>> =
  communityMessages.en.spend.tiers;

/** A tier name in `locale`: "Budget" / "Tiết kiệm". */
export function spendTierLabel(tier: PublicPlanSpendTier, locale: Locale = "en"): string {
  return messagesFor(locale).spend.tiers[tier];
}

/** Explore "Budget" filter chips (query key `spend`). */
export const SPEND_FILTER_LABELS: Readonly<Record<SpendFilter, string>> = {
  low: SPEND_TIER_LABELS.LOW,
  medium: SPEND_TIER_LABELS.MEDIUM,
  high: SPEND_TIER_LABELS.HIGH,
};

const SPEND_FILTER_TIERS: Readonly<Record<SpendFilter, PublicPlanSpendTier>> = {
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
};

/** A Budget chip in `locale`: "Mid-range" / "Vừa phải". */
export function spendFilterLabel(filter: SpendFilter, locale: Locale = "en"): string {
  return spendTierLabel(SPEND_FILTER_TIERS[filter], locale);
}

/** Explore "People" filter chips (query key `people`), I-D4. */
export const PEOPLE_FILTER_LABELS: Readonly<Record<PeopleFilter, string>> = {
  "1": "Solo",
  "2": "2",
  "3-5": "3–5",
  "6+": "6+",
};

/** A People chip in `locale`: "Solo" / "Một mình"; the numbers stay as they are. */
export function peopleFilterLabel(filter: PeopleFilter, locale: Locale = "en"): string {
  return filter === "1" ? messagesFor(locale).spend.solo : PEOPLE_FILTER_LABELS[filter];
}

/** Spelled out for the active-filter row and screen readers: "Solo", "3–5 people". */
export function peopleFilterDescription(filter: PeopleFilter, locale: Locale = "en"): string {
  const t = messagesFor(locale).spend;
  return filter === "1" ? t.solo : t.people(PEOPLE_FILTER_LABELS[filter]);
}

/** "1 person" / "4 people"; vi "4 người". */
export function groupSizeLabel(groupSize: number, locale: Locale = "en"): string {
  return messagesFor(locale).spend.groupSize(groupSize);
}

/**
 * A decimal amount in a short form with its currency: "₫1.2M", "₫850K", "$62.6" (vi "1,2 Tr ₫").
 * One fraction digit at most, so "₫18.4M" keeps its tenth (compact notation alone would round it
 * to "₫18M").
 */
export function formatCompactMoney(
  amount: string,
  currency: string,
  locale: Locale = "en",
): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    // A code Intl does not accept: number first, then the code, as in "1.2M XYZ".
    const compact = new Intl.NumberFormat(intlLocale(locale), {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
    return `${compact} ${currency}`;
  }
}

/** A count in a short form: en "1.2K" (as `formatEngagementCount`), vi "1,2 N". */
export function formatCompactCount(count: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(locale === "vi" ? intlLocale(locale) : "en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}

/** "~₫1.2M per person/day"; vi "~1,2 Tr ₫/người/ngày". */
export function perPersonPerDayLabel(spend: PublicPlanSpendDto, locale: Locale = "en"): string {
  return messagesFor(locale).spend.perPersonPerDay(
    formatCompactMoney(spend.perPersonPerDay, spend.currency, locale),
  );
}

/** "Total ₫18.4M · ~₫1.2M per person/day"; vi "Tổng 18,4 Tr ₫ · ~1,2 Tr ₫/người/ngày". */
export function spendTotalLabel(spend: PublicPlanSpendDto, locale: Locale = "en"): string {
  const total = messagesFor(locale).spend.total(
    formatCompactMoney(spend.total, spend.currency, locale),
  );
  return `${total} · ${perPersonPerDayLabel(spend, locale)}`;
}

/**
 * The card line: "4 people · ~₫1.2M per person/day", "4 people" without spend, or `null` when the
 * plan has neither. A `null` tier still shows its amount (I-D2); it only cannot be filtered.
 */
export function planCardSpendLine(
  groupSize: number | null,
  spend: PublicPlanSpendDto | null,
  locale: Locale = "en",
): string | null {
  const parts = [
    groupSize !== null && groupSize > 0 ? groupSizeLabel(groupSize, locale) : null,
    spend ? perPersonPerDayLabel(spend, locale) : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(" · ") : null;
}
