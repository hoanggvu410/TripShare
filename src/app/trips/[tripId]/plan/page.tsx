import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";
import { formatCalendarRange } from "@/shared/format/date";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";
import { listPlaces } from "@/modules/planning/server";

export const metadata: Metadata = { title: "Plan · TripShare" };

export default async function TripPlanPage({ params }: { params: Promise<{ tripId: string }> }) {
  const [{ tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const [trip, members, places] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
    listPlaces(user.id, tripId),
  ]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;

  return (
    <>
      <GlobalNavbar
        activeHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripHeader
          title={trip.name}
          destination={trip.destination}
          dateRange={formatCalendarRange(trip.startDate, trip.endDate)}
          status={trip.currentUserRole === "OWNER" ? "Trip owner" : "Member"}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            src: member.image ?? undefined,
          }))}
        />
        <TripTabs
          items={createCoreTripNavigation({
            routeBase,
            planCount: places.length,
            memberCount: members.length,
          })}
          activeValue="plan"
        />
        <PlanPlaceWorkspace
          tripId={tripId}
          currentUserId={user.id}
          initialAccess={{
            currentUserRole: trip.currentUserRole,
            planMode: trip.planMode,
          }}
          initialPlaces={places}
        />
      </PageContainer>
    </>
  );
}
