// Wave I (plan 38 §4.1): spend tier and group-size filters for public plans. Pure and client-safe:
// `validation.ts` imports the filter lists and is reachable from client components, so this file
// must not import Prisma (`expenses/domain/money.ts` does).
import type { PublicPlanSpendTier } from "@/modules/community/domain/dto";
import { currencyFractionDigits } from "@/shared/money/format-money";

/** I-D1: per person per day in VND. LOW < 800,000; MEDIUM 800,000-2,500,000 inclusive; HIGH above. */
export const SPEND_TIER_THRESHOLDS_VND = { lowBelow: 800_000, highAbove: 2_500_000 } as const;

/**
 * I-D2: static rates to VND, only used to place a plan in a tier. Estimates, updated by hand;
 * last set 2026-12-01 (plan 38 §4.1). A currency missing here gets tier `null` ("unknown").
 */
export const SPEND_RATES_TO_VND: Readonly<Record<string, number>> = {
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
};

/** I-D4: Explore group-size filter values (query key `people`). */
export const PEOPLE_FILTERS = ["1", "2", "3-5", "6+"] as const;
export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

/** I-D1: Explore spend filter values (query key `spend`). */
export const SPEND_FILTERS = ["low", "medium", "high"] as const;
export type SpendFilter = (typeof SPEND_FILTERS)[number];

// Rates have at most four decimals, so scaling them by 10^4 keeps the comparison exact.
const RATE_SCALE = 10_000n;

/** Spend per person per day in minor units, rounded down; `null` without people or days. */
/** Tính chi phí mỗi người mỗi ngày. */
export function perPersonPerDayMinor(
  totalMinor: bigint,
  groupSize: number,
  days: number,
): bigint | null {
  if (!Number.isSafeInteger(groupSize) || !Number.isSafeInteger(days)) return null;
  if (groupSize < 1 || days < 1) return null;
  return totalMinor / (BigInt(groupSize) * BigInt(days));
}

/**
 * Tier of a per-person-per-day amount (minor units of `currency`), or `null` when the currency has
 * no rate. Minor units follow the currency's ISO digits (VND/JPY 0, USD/EUR 2), the same as the
 * Expense money helpers for every currency Expenses accept.
 */
/** Xếp mức chi tiêu thấp, vừa, cao. */
export function spendTierFor(
  currency: string,
  perPersonPerDayMinor: bigint,
): PublicPlanSpendTier | null {
  if (!Object.hasOwn(SPEND_RATES_TO_VND, currency)) return null;
  const rate = SPEND_RATES_TO_VND[currency]!;
  const minorPerMajor = 10n ** BigInt(currencyFractionDigits(currency));
  const scaledVnd = perPersonPerDayMinor * BigInt(Math.round(rate * Number(RATE_SCALE)));
  const unit = minorPerMajor * RATE_SCALE;
  if (scaledVnd < BigInt(SPEND_TIER_THRESHOLDS_VND.lowBelow) * unit) return "LOW";
  if (scaledVnd > BigInt(SPEND_TIER_THRESHOLDS_VND.highAbove) * unit) return "HIGH";
  return "MEDIUM";
}
