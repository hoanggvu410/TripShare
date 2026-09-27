import type { Metadata } from "next";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  TravelCompanionsCard,
  TripHeroCard,
  TripRouteSummary,
  UpcomingItinerarySummary,
} from "@/components/trips/trip-overview-cards";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { tripOverviewMock } from "@/mocks/trip-overview";
import { uiPreviewUser } from "@/mocks/ui-preview";

export const metadata: Metadata = {
  title: `${tripOverviewMock.name} · TripShare`,
  description: `Trip overview for ${tripOverviewMock.destination}.`,
};

interface TripOverviewPageProps {
  params: Promise<{ tripId: string }>;
}

export default async function TripOverviewPage({ params }: TripOverviewPageProps) {
  const { tripId } = await params;
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const members = tripOverviewMock.members.map((member) => ({ name: member.name }));
  const tabs = createCoreTripNavigation({
    routeBase,
    memberCount: tripOverviewMock.members.length,
  });

  return (
    <>
      <GlobalNavbar activeHref={routeBase} dashboardHref={routeBase} user={uiPreviewUser} />
      <PageContainer as="main" className="pb-12">
        <TripHeader
          title={tripOverviewMock.name}
          destination={tripOverviewMock.destination}
          dateRange={tripOverviewMock.dateRange}
          status={tripOverviewMock.status}
          members={members}
          showBackLink={false}
        />
        <TripTabs items={tabs} activeValue="overview" />

        <section
          aria-label="Trip overview"
          className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12"
        >
          <TripHeroCard trip={tripOverviewMock} className="order-1 xl:col-span-5" />
          <TravelCompanionsCard
            tripId={tripId}
            members={tripOverviewMock.members}
            className="order-4 md:order-2 xl:col-span-7"
          />
          <TripRouteSummary
            route={tripOverviewMock.route}
            className="order-2 md:order-3 xl:col-span-5"
          />
          <UpcomingItinerarySummary
            tripId={tripId}
            days={tripOverviewMock.itinerary}
            className="order-3 md:order-4 xl:col-span-7"
          />
        </section>
      </PageContainer>
    </>
  );
}
