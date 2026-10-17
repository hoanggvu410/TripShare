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

export const metadata: Metadata = { title: "Members · TripShare" };

function formatDateRange(startDate: string, endDate: string) {
  const [startYear, startMonth, startDay] = startDate.split("-");
  const [endYear, endMonth, endDay] = endDate.split("-");
  if (startYear === endYear && startMonth === endMonth) {
    return `${Number(startDay)}–${Number(endDay)}/${startMonth}`;
  }
  return `${Number(startDay)}/${startMonth}/${startYear}–${Number(endDay)}/${endMonth}/${endYear}`;
}

function formatJoinedAt(value: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("day")}/${part("month")}/${part("year")}`;
}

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
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripHeader
          title={trip.name}
          destination={trip.destination}
          dateRange={formatDateRange(trip.startDate, trip.endDate)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            src: member.image ?? undefined,
          }))}
        />
        <TripTabs items={tabs} activeValue="members" />
        <section
          className="mt-8 grid gap-7 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]"
          aria-labelledby="members-heading"
        >
          <div>
            <div className="mb-5 flex items-end justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
                  Travel together
                </p>
                <h2
                  id="members-heading"
                  className="mt-1 text-2xl font-semibold leading-[1.2] tracking-[-0.02em]"
                >
                  {members.length} people on this trip
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  People planning this trip together.
                </p>
              </div>
            </div>
            <ul className="grid gap-2">
              {members.map((member) => {
                const name = member.nickname ?? member.name ?? "Traveler";
                const owner = member.role === "OWNER";
                return (
                  <li
                    key={member.userId}
                    className="flex min-w-0 items-center gap-3 rounded-card border border-border bg-surface p-4 sm:gap-4"
                  >
                    <Avatar name={name} src={member.image ?? undefined} size="default" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-words font-semibold">{name}</h3>
                        {member.userId === user.id ? (
                          <span className="text-xs text-muted-foreground">(You)</span>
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
                        Joined {formatJoinedAt(member.joinedAt)}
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
          <aside className="grid content-start gap-4" aria-label="Roles and invitations">
            <Card className="shadow-none">
              <UsersRound className="size-5 text-primary" aria-hidden />
              <h2 className="mt-3 text-lg font-semibold">Member permissions</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The owner manages trip details and members. Members can leave the group; a valid
                invitation link lets them rejoin.
              </p>
            </Card>
            {trip.currentUserRole === "OWNER" ? (
              <Card className="shadow-none">
                <h2 className="text-lg font-semibold">Invite companions</h2>
                <p className="mb-4 mt-2 text-sm leading-6 text-muted-foreground">
                  Create a time-limited link for others to join this trip.
                </p>
                <InviteLinkButton tripId={tripId} />
              </Card>
            ) : (
              <Card className="shadow-none">
                <h2 className="mb-4 text-lg font-semibold">Your membership</h2>
                <LeaveTripButton tripId={tripId} />
              </Card>
            )}
          </aside>
        </section>
      </PageContainer>
    </>
  );
}
