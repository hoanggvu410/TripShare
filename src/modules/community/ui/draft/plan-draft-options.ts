import {
  PLAN_DRAFT_STOPS_PER_DAY,
  type PlanDraftInterest,
  type PlanDraftPace,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";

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

export const BUDGET_LABELS: Record<PlanDraftRequest["budget"], string> = {
  budget: "Budget",
  moderate: "Mid-range",
  premium: "Premium",
};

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
