import {
  PLAN_DRAFT_BUDGET_RANGES_VND,
  PLAN_DRAFT_STOPS_PER_DAY,
  type PlanDraftBudgetScope,
  type PlanDraftInterest,
  type PlanDraftPace,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";
import { currencyLabel } from "@/shared/money/format-money";

/** English labels for the frozen request enums (plan 29 §5.1); the values are sent as is. */
export const INTEREST_LABELS: Record<PlanDraftInterest, string> = {
  food: "Food",
  cafe: "Cafés",
  nature: "Nature",
  beach: "Beaches",
  history: "History",
  culture: "Culture",
  shopping: "Shopping",
  nightlife: "Nightlife",
  photography: "Photo spots",
  adventure: "Adventure",
  family: "Family-friendly",
};

export const PACE_LABELS: Record<PlanDraftPace, string> = {
  relaxed: "Relaxed",
  balanced: "Balanced",
  packed: "Packed",
};

export function paceHint(pace: PlanDraftPace): string {
  const { min, max } = PLAN_DRAFT_STOPS_PER_DAY[pace];
  return `${min}–${max} stops a day`;
}

/** Plan 30 A-D2: the enum values stay `budget | moderate | premium`. */
export const BUDGET_LABELS: Record<PlanDraftRequest["budget"], string> = {
  budget: "Low budget",
  moderate: "Medium",
  premium: "Premium",
};

type BudgetRange = { min: number | null; max: number | null };

const compactVnd = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const fullVnd = new Intl.NumberFormat("en-US");

function formatRange(range: BudgetRange, format: (amount: number) => string): string {
  const currency = `\u00a0${currencyLabel("VND")}`;
  if (range.min === null && range.max !== null) return `Under ${format(range.max)}${currency}`;
  if (range.max === null && range.min !== null) return `Over ${format(range.min)}${currency}`;
  return `${format(range.min ?? 0)}–${format(range.max ?? 0)}${currency}`;
}

/** Short range for a budget segment, e.g. "500K–2M ₫" (VND per person per day). */
export function budgetHint(
  scope: PlanDraftBudgetScope,
  budget: PlanDraftRequest["budget"],
): string {
  return formatRange(PLAN_DRAFT_BUDGET_RANGES_VND[scope][budget], (amount) =>
    compactVnd.format(amount),
  );
}

/**
 * The chosen level spelled out (plan 30 A-D2), e.g.
 * "In Vietnam: 500,000–2,000,000 ₫/person/day · estimate, flights excluded".
 */
export function budgetRangeText(
  scope: PlanDraftBudgetScope,
  budget: PlanDraftRequest["budget"],
): string {
  const range = formatRange(PLAN_DRAFT_BUDGET_RANGES_VND[scope][budget], (amount) =>
    fullVnd.format(amount),
  );
  return `${scope === "domestic" ? "In Vietnam" : "Abroad"}: ${range}/person/day · estimate, flights excluded`;
}

export const GROUP_LABELS: Record<PlanDraftRequest["group"], string> = {
  solo: "Solo",
  couple: "Couple",
  friends: "Friends",
  family: "Family",
};

/** Label for an interest key from `interestCoverage`, which is typed as a plain string. */
export function interestLabel(key: string): string {
  return key in INTEREST_LABELS ? INTEREST_LABELS[key as PlanDraftInterest] : key;
}

/** Currencies Expenses supports, as on the Create Trip form (UI-02 decision 2026-10-24). */
export const DRAFT_TRIP_CURRENCIES: Array<[string, string]> = [
  ["VND", "Vietnamese đồng"],
  ["USD", "US dollar"],
  ["EUR", "Euro"],
  ["JPY", "Japanese yen"],
];

export function pluralize(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Day 2", "Days 2 and 3", "Days 1, 2 and 4". */
export function formatDayList(dayIndexes: number[]): string {
  const sorted = [...dayIndexes].sort((first, second) => first - second);
  if (sorted.length === 1) return `Day ${sorted[0]}`;
  return `Days ${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]}`;
}
