import {
  PLAN_DRAFT_BUDGET_RANGES_VND,
  PLAN_DRAFT_STOPS_PER_DAY,
  type PlanDraftBudgetScope,
  type PlanDraftInterest,
  type PlanDraftPace,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { INTL_LOCALE, isLocale, type Locale } from "@/shared/i18n/locales";
import { compactVietnameseNumber, currencyLabel } from "@/shared/money/format-money";

// Wave J (plan 39): helpers take an optional trailing `locale` (default "en", output unchanged).
// Callers may pass a helper straight to `Array.map`, where the index lands in `locale`.
/** Lấy bộ chữ theo ngôn ngữ. */
function messagesFor(locale: Locale) {
  return draftMessages[isLocale(locale) ? locale : "en"];
}

/** English labels for the frozen request enums (plan 29 §5.1); the values are sent as is. */
export const INTEREST_LABELS: Record<PlanDraftInterest, string> = { ...draftMessages.en.interests };

export const PACE_LABELS: Record<PlanDraftPace, string> = { ...draftMessages.en.paces };

/** Gợi ý số điểm dừng mỗi ngày theo nhịp độ. */
export function paceHint(pace: PlanDraftPace, locale: Locale = "en"): string {
  const { min, max } = PLAN_DRAFT_STOPS_PER_DAY[pace];
  return messagesFor(locale).paceHint(`${min}–${max}`);
}

/** Plan 30 A-D2: the enum values stay `budget | moderate | premium`. */
export const BUDGET_LABELS: Record<PlanDraftRequest["budget"], string> = {
  ...draftMessages.en.budgets,
};

export const GROUP_LABELS: Record<PlanDraftRequest["group"], string> = {
  ...draftMessages.en.groups,
};

type BudgetRange = { min: number | null; max: number | null };

/** Bộ định dạng tiền VND rút gọn. */
function compactVnd(locale: Locale) {
  return new Intl.NumberFormat(isLocale(locale) ? INTL_LOCALE[locale] : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
}

/** Bộ định dạng tiền VND đầy đủ. */
function fullVnd(locale: Locale) {
  return new Intl.NumberFormat(isLocale(locale) ? INTL_LOCALE[locale] : "en-US");
}

/** Định dạng một khoảng tiền. */
function formatRange(
  range: BudgetRange,
  format: (amount: number) => string,
  locale: Locale,
): string {
  const t = messagesFor(locale);
  const currency = ` ${currencyLabel("VND")}`;
  if (range.min === null && range.max !== null) return `${t.under(format(range.max))}${currency}`;
  if (range.max === null && range.min !== null) return `${t.over(format(range.min))}${currency}`;
  return `${format(range.min ?? 0)}–${format(range.max ?? 0)}${currency}`;
}

/** Short range for a budget segment, e.g. "500K–2M ₫" (VND per person per day). */
/** Gợi ý ngắn cho mức ngân sách. */
export function budgetHint(
  scope: PlanDraftBudgetScope,
  budget: PlanDraftRequest["budget"],
  locale: Locale = "en",
): string {
  const format = compactVnd(locale);
  return formatRange(
    PLAN_DRAFT_BUDGET_RANGES_VND[scope][budget],
    (amount) => (locale === "vi" ? compactVietnameseNumber(amount) : format.format(amount)),
    locale,
  );
}

/**
 * The chosen level spelled out (plan 30 A-D2), e.g.
 * "In Vietnam: 500,000–2,000,000 ₫/person/day · estimate, flights excluded".
 */
/** Diễn đạt đầy đủ khoảng ngân sách. */
export function budgetRangeText(
  scope: PlanDraftBudgetScope,
  budget: PlanDraftRequest["budget"],
  locale: Locale = "en",
): string {
  const format = fullVnd(locale);
  const range = formatRange(
    PLAN_DRAFT_BUDGET_RANGES_VND[scope][budget],
    (amount) => format.format(amount),
    locale,
  );
  return messagesFor(locale).budgetRange({ domestic: scope === "domestic", range });
}

/** Label for an interest key from `interestCoverage`, which is typed as a plain string. */
/** Lấy tên sở thích theo ngôn ngữ. */
export function interestLabel(key: string, locale: Locale = "en"): string {
  const labels = messagesFor(locale).interests;
  return key in labels ? labels[key as PlanDraftInterest] : key;
}

/** Currencies Expenses supports, as on the Create Trip form (UI-02 decision 2026-10-24). */
export const DRAFT_TRIP_CURRENCIES: Array<[string, string]> = Object.entries(
  draftMessages.en.currencies,
);

/** The currency options in `locale`: `[code, name]`. */
/** Danh sách tiền tệ để chọn. */
export function draftTripCurrencies(locale: Locale = "en"): Array<[string, string]> {
  return Object.entries(messagesFor(locale).currencies);
}

/** Ghép số với danh từ số ít hoặc số nhiều. */
export function pluralize(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Day 2", "Days 2 and 3", "Days 1, 2 and 4"; vi "Ngày 2", "Ngày 1, 2 và 4". */
/** Ghép danh sách ngày thành chữ. */
export function formatDayList(dayIndexes: number[], locale: Locale = "en"): string {
  const t = messagesFor(locale);
  const sorted = [...dayIndexes].sort((first, second) => first - second);
  if (sorted.length === 1) return t.day(sorted[0]!);
  return t.dayList({ first: sorted.slice(0, -1).join(", "), last: sorted[sorted.length - 1]! });
}
