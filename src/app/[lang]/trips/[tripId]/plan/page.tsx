import type { Metadata } from "next";
import { CalendarPlus } from "lucide-react";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { Button } from "@/shared/ui/button";
import { PageContainer } from "@/shared/layout/page-container";
import { CopyItineraryButton } from "@/modules/planning/ui/copy-itinerary-button";
import { SaveOfflineButton } from "@/modules/planning/ui/save-offline-button";
import { planningMessages } from "@/modules/planning/ui/messages";
import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import { formatDateRange } from "@/shared/i18n/format";
import { toLocale } from "@/shared/i18n/locales";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";
import { loadTripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";

type PlanPageParams = { params: Promise<{ lang: string; tripId: string }> };

/** Tạo tiêu đề tab Kế hoạch. */
export async function generateMetadata({ params }: PlanPageParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: planningMessages[toLocale(lang)].page.metaTitle };
}

/** Trang tab Kế hoạch (lịch trình và bản đồ). */
export default async function TripPlanPage({ params }: PlanPageParams) {
  const [{ lang, tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const locale = toLocale(lang);
  const t = planningMessages[locale].page;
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
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? t.traveler, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="pt-5" />
        <TripHeader
          className="pt-2"
          showBackLink={false}
          title={trip.name}
          destination={trip.destination}
          dateRange={formatDateRange(locale, trip.startDate, trip.endDate)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? t.traveler,
            seed: member.userId,
            src: member.image ?? undefined,
          }))}
        />
        {/* Thanh tab của chuyến đi */}
        <TripWorkspaceTabs tripId={tripId} counts={counts} active="plan" />
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
          {/* Nút sao chép lịch trình dạng chữ */}
          <CopyItineraryButton tripId={tripId} />
          <SaveOfflineButton tripId={tripId} />
          {/* Nút Thêm vào lịch: tải file .ics của lịch trình */}
          <Button asChild variant="secondary" size="sm">
            <a
              href={`/api/v1/trips/${encodeURIComponent(tripId)}/calendar?lang=${locale}`}
              download
              title={planningMessages[locale].calendar.hint}
            >
              <CalendarPlus aria-hidden="true" />
              {planningMessages[locale].calendar.addToCalendar}
            </a>
          </Button>
        </div>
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
