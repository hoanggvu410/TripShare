import { tripsMessages } from "@/modules/trips/ui/messages";
import type { TripTabItem } from "@/modules/trips/ui/trip-tabs";
import type { Locale } from "@/shared/i18n/locales";

interface CoreTripNavigationOptions {
  routeBase: `/trips/${string}`;
  planCount?: number;
  memberCount?: number;
  expenseCount?: number;
  locale?: Locale;
}

/** Danh sách tab Kế hoạch, Chi phí, Thành viên. */
export function createCoreTripNavigation({
  routeBase,
  planCount,
  memberCount,
  expenseCount,
  locale = "en",
}: CoreTripNavigationOptions): TripTabItem[] {
  const t = tripsMessages[locale].tabs;
  return [
    { value: "overview", label: t.overview, href: routeBase },
    { value: "plan", label: t.plan, href: `${routeBase}/plan`, count: planCount },
    { value: "expenses", label: t.expenses, href: `${routeBase}/expenses`, count: expenseCount },
    {
      value: "members",
      label: t.members,
      href: `${routeBase}/members`,
      count: memberCount,
    },
  ];
}
