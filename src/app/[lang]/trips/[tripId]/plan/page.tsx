import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import { formatCalendarRange } from "@/shared/format/date";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";
import { loadTripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";

export const metadata: Metadata = { title: "Plan · TripShare" };

export default async function TripPlanPage({ params }: { params: Promise<{ tripId: string }> }) {
  const [{ tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const [trip, members, places, itinerary] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
    listPlaces(user.id, tripId),
    // Plan 36 G3: shown read-only while realtime connects; without it the skeleton shows.
    getMaterializedItinerary(user.id, tripId).catch(() => null),
  ]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const counts = await loadTripWorkspaceCounts(
    user.id,
    { id: tripId, currency: trip.currency },
    { places, members },
  );

  return (
    <>
      <GlobalNavbar
        activeHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="pt-5" />
        <TripHeader
          className="pt-2"
          showBackLink={false}
          title={trip.name}
          destination={trip.destination}
          dateRange={formatCalendarRange(trip.startDate, trip.endDate)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            seed: member.userId,
            src: member.image ?? undefined,
          }))}
        />
        <TripWorkspaceTabs tripId={tripId} counts={counts} active="plan" />
        <PlanPlaceWorkspace
          tripId={tripId}
          currentUserId={user.id}
          initialAccess={{
            currentUserRole: trip.currentUserRole,
            planMode: trip.planMode,
          }}
          initialPlaces={places}
          initialItinerary={itinerary}
        />
      </PageContainer>
    </>
  );
}
