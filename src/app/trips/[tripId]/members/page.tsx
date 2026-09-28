import type { Metadata } from "next";
import { Crown, ShieldCheck, UserRoundCheck, UsersRound } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  InviteLinkButton,
  LeaveTripButton,
  RemoveMemberButton,
} from "@/components/members/member-actions";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { listTripMembers } from "@/services/member-service";
import { getTripForUser } from "@/services/trip-service";

export const metadata: Metadata = { title: "Trip Members · TripShare" };

export default async function TripMembersPage({ params }: { params: Promise<{ tripId: string }> }) {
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
        activeHref="/trips"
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
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            src: member.image ?? undefined,
          }))}
        />
        <TripTabs items={tabs} activeValue="members" />
        <section className="mt-8 grid gap-7 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div>
            <div className="mb-4 flex items-end justify-between">
              <div>
                <h2 className="text-xl font-bold">Travel companions</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Safe member profiles for this private Trip.
                </p>
              </div>
              <Badge variant="outline">{members.length}</Badge>
            </div>
            <ul className="grid gap-4">
              {members.map((member) => {
                const name = member.nickname ?? member.name ?? "Traveler";
                const owner = member.role === "OWNER";
                return (
                  <li
                    key={member.userId}
                    className="flex items-center gap-4 rounded-card border border-border bg-surface p-4 shadow-xs"
                  >
                    <Avatar name={name} src={member.image ?? undefined} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{name}</h3>
                        {member.userId === user.id ? (
                          <span className="text-sm text-muted-foreground">(You)</span>
                        ) : null}
                        <Badge variant={owner ? "yellow" : "neutral"}>
                          {owner ? <Crown className="size-3" aria-hidden /> : null}
                          {owner ? "Owner" : "Member"}
                        </Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                        {owner ? (
                          <ShieldCheck className="size-4" aria-hidden />
                        ) : (
                          <UserRoundCheck className="size-4" aria-hidden />
                        )}
                        Joined{" "}
                        {new Date(member.joinedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}
                      </p>
                    </div>
                    {trip.currentUserRole === "OWNER" && !owner ? (
                      <RemoveMemberButton tripId={tripId} userId={member.userId} name={name} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
          <aside className="grid content-start gap-5">
            <Card>
              <UsersRound className="size-6 text-primary" aria-hidden />
              <h2 className="mt-3 font-bold">Member access</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Owner manages metadata and membership. Members may leave and can rejoin using a
                still-valid generic invite.
              </p>
            </Card>
            {trip.currentUserRole === "OWNER" ? (
              <Card>
                <h2 className="mb-4 font-bold">Invite companions</h2>
                <InviteLinkButton tripId={tripId} />
              </Card>
            ) : (
              <Card>
                <h2 className="mb-4 font-bold">Your membership</h2>
                <LeaveTripButton tripId={tripId} />
              </Card>
            )}
          </aside>
        </section>
      </PageContainer>
    </>
  );
}
