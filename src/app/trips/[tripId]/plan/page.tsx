import type { Metadata } from "next";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  DaySelector,
  PlanItineraryPane,
  PlanMapPreview,
  PlanViewToggle,
  type PlanMapMarker,
} from "@/components/plan/plan-workspace";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { cn } from "@/lib/utils";
import { tripOverviewMock } from "@/mocks/trip-overview";
import { tripPlanMock } from "@/mocks/trip-plan";
import { uiPreviewUser } from "@/mocks/ui-preview";

export const metadata: Metadata = {
  title: `Plan · ${tripOverviewMock.name} · TripShare`,
  description: `Read-only itinerary plan for ${tripOverviewMock.destination}.`,
};

interface TripPlanPageProps {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function buildPlanHref(routeBase: string, day: number, view: "plan" | "map", placeId?: string) {
  const params = new URLSearchParams();
  if (day !== 1) params.set("day", String(day));
  if (view !== "plan") params.set("view", view);
  if (placeId) params.set("place", placeId);
  const query = params.toString();
  return query ? `${routeBase}/plan?${query}` : `${routeBase}/plan`;
}

export default async function TripPlanPage({ params, searchParams }: TripPlanPageProps) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const requestedDay = Number.parseInt(firstValue(query.day), 10);
  const activeDayIndex =
    Number.isInteger(requestedDay) && requestedDay >= 1 && requestedDay <= tripPlanMock.days.length
      ? requestedDay
      : 1;
  const activeView = firstValue(query.view) === "map" ? "map" : "plan";
  const activeDay = tripPlanMock.days[activeDayIndex - 1] ?? tripPlanMock.days[0];
  const validPlaceIds = new Set(activeDay.items.map((item) => item.placeId));
  const requestedPlaceId = firstValue(query.place);
  const selectedPlaceId = validPlaceIds.has(requestedPlaceId)
    ? requestedPlaceId
    : activeDay.items[0]?.placeId;
  const placeById = new Map(tripPlanMock.places.map((place) => [place.id, place]));
  const markers: PlanMapMarker[] = activeDay.items.flatMap((item) => {
    const place = placeById.get(item.placeId);
    return place
      ? [
          {
            ...place,
            order: item.order,
            href: buildPlanHref(routeBase, activeDayIndex, "map", place.id),
          },
        ]
      : [];
  });

  const members = tripOverviewMock.members.map((member) => ({ name: member.name }));
  const tabs = createCoreTripNavigation({
    routeBase,
    planCount: tripPlanMock.days.length,
    memberCount: tripOverviewMock.members.length,
  });
  const dayOptions = tripPlanMock.days.map((day) => ({
    dayIndex: day.dayIndex,
    label: `Day ${day.dayIndex}`,
    shortDate: day.shortDate,
    href: buildPlanHref(routeBase, day.dayIndex, activeView),
  }));

  return (
    <>
      <GlobalNavbar activeHref="/trips" dashboardHref={routeBase} user={uiPreviewUser} />
      <PageContainer as="main" className="pb-12">
        <TripHeader
          title={tripOverviewMock.name}
          destination={tripOverviewMock.destination}
          dateRange={tripOverviewMock.dateRange}
          status={tripOverviewMock.status}
          members={members}
          canShare={false}
          showMore={false}
        />
        <TripTabs items={tabs} activeValue="plan" />

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <PlanViewToggle
            activeView={activeView}
            planHref={buildPlanHref(routeBase, activeDayIndex, "plan", selectedPlaceId)}
            mapHref={buildPlanHref(routeBase, activeDayIndex, "map", selectedPlaceId)}
          />
          <p className="text-xs text-muted-foreground">
            {tripPlanMock.currentUserRole} · Plan mode {tripPlanMock.planMode} · Editing and
            comments are not connected in this frontend preview.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className={cn("min-w-0", activeView === "map" && "hidden xl:block")}>
            <DaySelector days={dayOptions} activeDay={activeDayIndex} />
            <PlanItineraryPane
              day={activeDay}
              places={tripPlanMock.places}
              selectedPlaceId={selectedPlaceId}
              className="mt-5"
            />
          </div>
          <PlanMapPreview
            markers={markers}
            selectedPlaceId={selectedPlaceId}
            className={cn(activeView === "plan" && "hidden xl:block")}
          />
        </div>
      </PageContainer>
    </>
  );
}
