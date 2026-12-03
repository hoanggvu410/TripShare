import "server-only";

import { currencyPrecision } from "@/modules/expenses/domain/money";
import { listExpenses } from "@/modules/expenses/server";
import { listPlaces } from "@/modules/planning/server";
import { listTripMembers } from "@/modules/trips/server";

export interface TripWorkspaceCounts {
  placeCount: number;
  /** Undefined when the trip currency does not support expenses yet. */
  expenseCount?: number;
  memberCount: number;
}

/** Kiểm tra tiền tệ của chuyến đi có dùng được cho chi phí không. */
export function tripSupportsExpenses(currency: string): boolean {
  try {
    currencyPrecision(currency);
    return true;
  } catch {
    return false;
  }
}

/**
 * Tab counts shared by every trip workspace tab (UI-01 D6): Plan = saved places,
 * Expenses = expenses, Members = members. Pass collections a page already loaded to avoid
 * querying them twice; `expenses: null` means the currency is unsupported.
 */
/** Đếm số địa điểm, khoản chi, thành viên cho các tab. */
export async function loadTripWorkspaceCounts(
  userId: string,
  trip: { id: string; currency: string },
  known: {
    places?: readonly unknown[];
    expenses?: readonly unknown[] | null;
    members?: readonly unknown[];
  } = {},
): Promise<TripWorkspaceCounts> {
  const [places, expenses, members] = await Promise.all([
    known.places ?? listPlaces(userId, trip.id),
    known.expenses !== undefined
      ? known.expenses
      : tripSupportsExpenses(trip.currency)
        ? listExpenses(userId, trip.id)
        : null,
    known.members ?? listTripMembers(userId, trip.id),
  ]);
  return {
    placeCount: places.length,
    expenseCount: expenses?.length,
    memberCount: members.length,
  };
}
