import type { Metadata } from "next";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  MemberManagement,
  type MemberFilterOption,
  type MemberRoleFilter,
} from "@/components/members/member-management";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { tripMembersMock } from "@/mocks/trip-members";
import { tripOverviewMock } from "@/mocks/trip-overview";
import { uiPreviewUser } from "@/mocks/ui-preview";

export const metadata: Metadata = {
  title: `Members · ${tripOverviewMock.name} · TripShare`,
  description: `Travel companions and collaboration access for ${tripOverviewMock.name}.`,
};

interface TripMembersPageProps {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function buildMembersHref(routeBase: `/trips/${string}`, role: MemberRoleFilter) {
  return role === "all" ? `${routeBase}/members` : `${routeBase}/members?role=${role}`;
}

export default async function TripMembersPage({ params, searchParams }: TripMembersPageProps) {
  const [{ tripId }, queryParams] = await Promise.all([params, searchParams]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const query = firstValue(queryParams.q).trim();
  const requestedRole = firstValue(queryParams.role).toLowerCase();
  const activeFilter: MemberRoleFilter =
    requestedRole === "owner" || requestedRole === "member" ? requestedRole : "all";
  const normalizedQuery = query.toLocaleLowerCase("en");
  const members = tripMembersMock.members.filter((member) => {
    const matchesRole = activeFilter === "all" || member.role.toLowerCase() === activeFilter;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      member.name.toLocaleLowerCase("en").includes(normalizedQuery) ||
      member.nickname?.toLocaleLowerCase("en").includes(normalizedQuery);
    return matchesRole && matchesQuery;
  });
  const filterOptions: MemberFilterOption[] = [
    {
      value: "all",
      label: "All",
      count: tripMembersMock.members.length,
      href: buildMembersHref(routeBase, "all"),
    },
    {
      value: "owner",
      label: "Owners",
      count: tripMembersMock.members.filter((member) => member.role === "OWNER").length,
      href: buildMembersHref(routeBase, "owner"),
    },
    {
      value: "member",
      label: "Members",
      count: tripMembersMock.members.filter((member) => member.role === "MEMBER").length,
      href: buildMembersHref(routeBase, "member"),
    },
  ];
  const membersForHeader = tripMembersMock.members.map((member) => ({ name: member.name }));
  const tabs = createCoreTripNavigation({
    routeBase,
    planCount: 7,
    memberCount: tripMembersMock.members.length,
  });

  return (
    <>
      <GlobalNavbar activeHref="/trips" dashboardHref={routeBase} user={uiPreviewUser} />
      <PageContainer as="main" className="pb-16">
        <TripHeader
          title={tripOverviewMock.name}
          destination={tripOverviewMock.destination}
          dateRange={tripOverviewMock.dateRange}
          status={tripOverviewMock.status}
          members={membersForHeader}
          canShare={false}
          showMore={false}
        />
        <TripTabs items={tabs} activeValue="members" />

        <MemberManagement
          data={tripMembersMock}
          members={members}
          filterOptions={filterOptions}
          activeFilter={activeFilter}
          query={query}
          routeBase={routeBase}
          tripName={tripOverviewMock.name}
        />
      </PageContainer>
    </>
  );
}
