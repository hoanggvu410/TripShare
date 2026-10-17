import type { TripTabItem } from "@/modules/trips/ui/trip-tabs";

interface CoreTripNavigationOptions {
  routeBase: `/trips/${string}`;
  planCount?: number;
  memberCount?: number;
  expenseCount?: number;
}

export function createCoreTripNavigation({
  routeBase,
  planCount,
  memberCount,
  expenseCount,
}: CoreTripNavigationOptions): TripTabItem[] {
  return [
    { value: "overview", label: "Overview", href: routeBase },
    { value: "plan", label: "Plan", href: `${routeBase}/plan`, count: planCount },
    { value: "expenses", label: "Expenses", href: `${routeBase}/expenses`, count: expenseCount },
    {
      value: "members",
      label: "Members",
      href: `${routeBase}/members`,
      count: memberCount,
    },
  ];
}
