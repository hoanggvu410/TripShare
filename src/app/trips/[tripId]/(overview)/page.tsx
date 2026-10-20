import type { Metadata } from "next";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { TripAttribution } from "@/modules/trips/ui/trip-attribution";
import { TripOverviewBento } from "@/app/trips/[tripId]/_components/overview/trip-overview-bento";
import { todayInHoChiMinh } from "@/app/trips/[tripId]/_components/overview/trip-overview-data";
import { TripOverviewStyles } from "@/app/trips/[tripId]/_components/overview/trip-overview-styles";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/trips/[tripId]/_components/workspace/trip-workspace-shell";
import {
  loadTripWorkspaceCounts,
  tripSupportsExpenses,
} from "@/app/trips/[tripId]/_components/workspace/workspace-counts";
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
  const expenses = tripSupportsExpenses(trip.currency) ? await listExpenses(user.id, tripId) : null;
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const counts = await loadTripWorkspaceCounts(
    user.id,
    { id: tripId, currency: trip.currency },
    { places, expenses, members },
  );

  return (
    <>
      <TripOverviewStyles />
      <GlobalNavbar
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <main
        id="main-content"
        className="trip-overview mx-auto mt-3 mb-12 w-full max-w-[1360px] rounded-[32px] px-5 py-6 sm:w-[calc(100%-48px)] sm:px-7 sm:py-7 xl:px-8"
      >
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="mb-5" />
        <TripWorkspaceTabs
          tripId={tripId}
          counts={counts}
          active="overview"
          className="mb-6 border-[var(--ov-line)]"
        />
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
