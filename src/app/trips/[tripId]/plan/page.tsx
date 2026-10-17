import type { Metadata } from "next";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { PlanPlaceWorkspace } from "@/components/plan/plan-place-workspace";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { listTripMembers } from "@/services/member-service";
import { listPlaces } from "@/services/place-service";
import { getTripForUser } from "@/services/trip-service";

export const metadata: Metadata = { title: "Plan · TripShare" };

function shortDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "2-digit", year: "numeric" })
    .format(new Date(year, month - 1, day))
    .replaceAll("-", "/");
}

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
          dateRange={`${shortDate(trip.startDate)} – ${shortDate(trip.endDate)}`}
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
