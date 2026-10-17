import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { TripAttribution } from "@/modules/trips/ui/trip-attribution";
import { TripManagementDialog } from "@/app/trips/[tripId]/_components/management/trip-management-dialog";
import { TripOverviewBento } from "@/app/trips/[tripId]/_components/overview/trip-overview-bento";
import {
  todayInHoChiMinh,
  tripOverviewAccess,
} from "@/app/trips/[tripId]/_components/overview/trip-overview-data";
import { TripOverviewStyles } from "@/app/trips/[tripId]/_components/overview/trip-overview-styles";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { currencyPrecision } from "@/modules/expenses/domain/money";
import { requireCurrentUser } from "@/modules/identity/session";
import { listExpenses } from "@/modules/expenses/server";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";

export const metadata: Metadata = { title: "Trip Overview · TripShare" };

export default async function TripOverviewPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const [{ tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const [trip, members, itinerary, places] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
    getMaterializedItinerary(user.id, tripId),
    listPlaces(user.id, tripId),
  ]);
  let expenseSupported = true;
  try {
    currencyPrecision(trip.currency);
  } catch {
    expenseSupported = false;
  }
  const expenses = expenseSupported ? await listExpenses(user.id, tripId) : null;
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const access = tripOverviewAccess(trip.currentUserRole, trip.planMode);
  const tabs = createCoreTripNavigation({
    routeBase,
    planCount: itinerary.days.reduce(
      (sum, day) => sum + day.items.filter((item) => !item.removedPlace).length,
      0,
    ),
    expenseCount: expenses?.length,
    memberCount: members.length,
  });

  return (
    <>
      <TripOverviewStyles />
      <GlobalNavbar
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <main
        id="main-content"
        className="trip-overview mx-auto mt-3 mb-12 w-full max-w-[1360px] rounded-[32px] px-5 py-6 sm:w-[calc(100%-48px)] sm:px-7 sm:py-7 xl:px-8"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/trips"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ov-muted)] hover:text-[var(--ov-blue)]"
          >
            <ChevronLeft size={17} aria-hidden="true" /> Back to My Trips
          </Link>
          {access.canManageTrip ? (
            <TripManagementDialog
              tripId={tripId}
              planMode={trip.planMode}
              tripName={trip.name}
              destination={trip.destination}
              description={trip.description}
            />
          ) : (
            <span className="rounded-full border border-[var(--ov-line)] bg-[var(--ov-panel)] px-3 py-2 text-xs font-semibold">
              Members
            </span>
          )}
        </div>
        <TripTabs items={tabs} activeValue="overview" className="mb-6 border-[var(--ov-line)]" />
        <TripOverviewBento
          trip={trip}
          members={members}
          itinerary={itinerary}
          places={places}
          expenses={expenses}
          today={todayInHoChiMinh()}
          userName={user.name?.trim().split(/\s+/)[0] || "traveler"}
          routeBase={routeBase}
        />
        <TripAttribution attribution={trip.attribution} />
      </main>
    </>
  );
}
