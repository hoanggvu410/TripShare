import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, MapPin, ShieldCheck, UsersRound } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { PublicationManagement } from "@/components/publication/publication-management";
import { TripOwnerActions } from "@/components/trips/trip-actions";
import { TripAttribution } from "@/components/trips/trip-attribution";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { listTripMembers } from "@/services/member-service";
import { getTripForUser } from "@/services/trip-service";

export const metadata: Metadata = { title: "Trip Overview · TripShare" };

export default async function TripOverviewPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const [{ tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const [trip, members] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
  ]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const tabs = createCoreTripNavigation({ routeBase, memberCount: members.length });
  return (
    <>
      <GlobalNavbar
        activeHref={routeBase}
        dashboardHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripHeader
          title={trip.name}
          destination={trip.destination}
          dateRange={`${trip.startDate} – ${trip.endDate}`}
          status={trip.currentUserRole === "OWNER" ? "Owner" : "Member"}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            src: member.image ?? undefined,
          }))}
        />
        <TripTabs items={tabs} activeValue="overview" />
        <TripAttribution attribution={trip.attribution} />
        <section aria-label="Trip overview" className="mt-8 grid gap-6 lg:grid-cols-3">
          <Card variant="hero" className="lg:col-span-2">
            <Badge variant="yellow">
              {trip.planMode === "EDIT" ? "Collaborative Plan" : "View-only Plan"}
            </Badge>
            <h2 className="mt-5 text-3xl font-bold">{trip.name}</h2>
            <p className="mt-3 max-w-2xl leading-7 opacity-85">
              {trip.description ?? "A private trip ready for you and your companions."}
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <span className="flex items-center gap-2">
                <MapPin aria-hidden />
                {trip.destination}
              </span>
              <span className="flex items-center gap-2">
                <CalendarDays aria-hidden />
                {trip.startDate} – {trip.endDate}
              </span>
            </div>
          </Card>
          <Card>
            <UsersRound className="size-7 text-primary" aria-hidden />
            <h2 className="mt-4 text-xl font-bold">
              {members.length} {members.length === 1 ? "traveler" : "travelers"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Membership is checked from the database on every protected request.
            </p>
            <Link
              className="mt-5 inline-flex font-semibold text-primary hover:underline"
              href={`${routeBase}/members`}
            >
              Manage companions
            </Link>
          </Card>
          <Card className="lg:col-span-2">
            <ShieldCheck className="size-7 text-primary" aria-hidden />
            <h2 className="mt-4 text-xl font-bold">Current access</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              You are a {trip.currentUserRole.toLowerCase()} in this private Trip. Plan content is
              available from the Plan tab with access controlled by the current mode.
            </p>
          </Card>
          {trip.currentUserRole === "OWNER" ? (
            <>
              <TripOwnerActions tripId={tripId} planMode={trip.planMode} />
              <PublicationManagement
                className="lg:col-span-3"
                tripId={tripId}
                tripName={trip.name}
                destination={trip.destination}
                description={trip.description}
              />
            </>
          ) : (
            <Card>
              <h2 className="font-bold">Member access</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                You can view this Trip and its members. Only the owner can change metadata, mode or
                membership.
              </p>
            </Card>
          )}
        </section>
      </PageContainer>
    </>
  );
}
