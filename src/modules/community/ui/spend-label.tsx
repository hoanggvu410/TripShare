// Wave I (plan 38 §4.3): labels for the group size and the spend of a public plan. Pure display
// helpers, safe in Server and Client Components. Amounts are rounded estimates ("~₫1.2M"); the
// exact figures stay in Expenses. Only the vi short form comes from `shared/money` (plan 40 K1.4).
// Wave J (plan 39): every helper takes an optional trailing `locale` (default "en", output unchanged).
import type { PublicPlanSpendDto, PublicPlanSpendTier } from "@/modules/community/domain/dto";
import type { PeopleFilter, SpendFilter } from "@/modules/community/domain/spend";
import { communityMessages } from "@/modules/community/ui/messages";
import { INTL_LOCALE, isLocale, type Locale } from "@/shared/i18n/locales";
import { compactVietnameseNumber, currencyLabel } from "@/shared/money/format-money";

// Callers may pass these helpers straight to `Array.map`, where the index lands in `locale`.
/** Lấy bộ chữ theo ngôn ngữ. */
function messagesFor(locale: Locale) {
  return communityMessages[isLocale(locale) ? locale : "en"];
}

/** Lấy mã ngôn ngữ cho bộ định dạng Intl. */
function intlLocale(locale: Locale) {
  return INTL_LOCALE[isLocale(locale) ? locale : "en"];
}

/** I-D1 tier names, shared by the detail page, the Publish form and the Explore filter. */
export const SPEND_TIER_LABELS: Readonly<Record<PublicPlanSpendTier, string>> =
  communityMessages.en.spend.tiers;

/** A tier name in `locale`: "Budget" / "Tiết kiệm". */
/** Tên mức chi tiêu theo ngôn ngữ. */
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

/** A Budget chip in `locale`: "Mid-range" / "Tầm trung". */
/** Nhãn bộ lọc mức chi tiêu. */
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
/** Nhãn bộ lọc số người. */
export function peopleFilterLabel(filter: PeopleFilter, locale: Locale = "en"): string {
  return filter === "1" ? messagesFor(locale).spend.solo : PEOPLE_FILTER_LABELS[filter];
}

/** Spelled out for the active-filter row and screen readers: "Solo", "3–5 people". */
/** Mô tả đầy đủ của bộ lọc số người. */
export function peopleFilterDescription(filter: PeopleFilter, locale: Locale = "en"): string {
  const t = messagesFor(locale).spend;
  return filter === "1" ? t.solo : t.people(PEOPLE_FILTER_LABELS[filter]);
}

/** "1 person" / "4 people"; vi "4 người". */
/** Chữ số người trong nhóm. */
export function groupSizeLabel(groupSize: number, locale: Locale = "en"): string {
  return messagesFor(locale).spend.groupSize(groupSize);
}

/**
 * A decimal amount in a short form with its currency: "₫1.2M", "₫850K", "$62.6" (vi "1,2 triệu ₫").
 * One fraction digit at most, so "₫18.4M" keeps its tenth (compact notation alone would round it
 * to "₫18M").
 */
/** Định dạng tiền rút gọn. */
export function formatCompactMoney(
  amount: string,
  currency: string,
  locale: Locale = "en",
): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  if (locale === "vi") return `${compactVietnameseNumber(value)}\u00a0${currencyLabel(currency)}`;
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
/** Định dạng số đếm rút gọn. */
export function formatCompactCount(count: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(locale === "vi" ? intlLocale(locale) : "en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}

/** "~₫1.2M per person/day"; vi "~1,2 triệu ₫/người/ngày". */
/** Chữ chi phí mỗi người mỗi ngày. */
export function perPersonPerDayLabel(spend: PublicPlanSpendDto, locale: Locale = "en"): string {
  return messagesFor(locale).spend.perPersonPerDay(
    formatCompactMoney(spend.perPersonPerDay, spend.currency, locale),
  );
}

/** "Total ₫18.4M · ~₫1.2M per person/day"; vi "Tổng 18,4 triệu ₫ · ~1,2 triệu ₫/người/ngày". */
/** Chữ tổng chi phí. */
export function spendTotalLabel(spend: PublicPlanSpendDto, locale: Locale = "en"): string {
  const total = messagesFor(locale).spend.total(
    formatCompactMoney(spend.total, spend.currency, locale),
  );
  return `${total} · ${perPersonPerDayLabel(spend, locale)}`;
}
