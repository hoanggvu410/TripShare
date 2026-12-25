import type { Metadata } from "next";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { TripAttribution } from "@/modules/trips/ui/trip-attribution";
import { TripOverviewBento } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-bento";
import { todayInHoChiMinh } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-data";
import { formatCalendarRange } from "@/shared/format/date";
import { PageContainer } from "@/shared/layout/page-container";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";
import {
  loadTripWorkspaceCounts,
  tripSupportsExpenses,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { requireCurrentUser } from "@/modules/identity/session";
import { listExpenses } from "@/modules/expenses/server";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";
import {
  getTripForUser,
  listBookings,
  listTripActivity,
  listChecklist,
  listPolls,
  listTripMembers,
  listTripPhotos,
} from "@/modules/trips/server";
import { TripActivity } from "@/modules/trips/ui/activity/trip-activity";
import { TripBookings } from "@/modules/trips/ui/bookings/trip-bookings";
import { TripChecklist } from "@/modules/trips/ui/checklist/trip-checklist";
import { TripPolls } from "@/modules/trips/ui/polls/trip-polls";
import { TripWeather } from "@/modules/planning/ui/trip-weather";
import { TripPhotosPanel } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-photos-panel";
import { isPhotoStorageEnabled } from "@/shared/storage/photo-storage";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { toLocale } from "@/shared/i18n/locales";

type TripOverviewPageProps = { params: Promise<{ lang: string; tripId: string }> };

/** Tạo tiêu đề trang tổng quan chuyến đi. */
export async function generateMetadata({ params }: TripOverviewPageProps): Promise<Metadata> {
  return { title: tripPagesMessages[toLocale((await params).lang)].meta.overview };
}

/** Trang tổng quan chuyến đi: lấy thành viên, lịch trình, địa điểm, chi phí, ảnh. */
export default async function TripOverviewPage({ params }: TripOverviewPageProps) {
  const [{ lang, tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const locale = toLocale(lang);
  const t = tripPagesMessages[locale];
  const [trip, members, itinerary, places, photos, checklist, polls, bookings, activity] =
    await Promise.all([
      getTripForUser(user.id, tripId),
      listTripMembers(user.id, tripId),
      getMaterializedItinerary(user.id, tripId),
      listPlaces(user.id, tripId),
      listTripPhotos(user.id, tripId),
      listChecklist(user.id, tripId),
      listPolls(user.id, tripId),
      listBookings(user.id, tripId),
      listTripActivity(user.id, tripId),
    ]);
  const expenses = tripSupportsExpenses(trip.currency) ? await listExpenses(user.id, tripId) : null;
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  const counts = await loadTripWorkspaceCounts(
    user.id,
    { id: tripId, currency: trip.currency },
    { places, expenses, members },
  );

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{
          id: user.id,
          name: user.name ?? t.fallbackName.traveler,
          avatarUrl: user.image ?? undefined,
        }}
      />
      <PageContainer as="main" className="pb-24">
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="pt-5" />
        <TripHeader
          className="pt-2"
          showBackLink={false}
          title={trip.name}
          destination={trip.destination}
          dateRange={formatCalendarRange(trip.startDate, trip.endDate, locale)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? t.fallbackName.member,
            seed: member.userId,
            src: member.image ?? undefined,
          }))}
        />
        {/* Thanh tab của chuyến đi */}
        <TripWorkspaceTabs tripId={tripId} counts={counts} active="overview" />
        <TripOverviewBento
          trip={trip}
          members={members}
          itinerary={itinerary}
          places={places}
          expenses={expenses}
          today={todayInHoChiMinh()}
          routeBase={routeBase}
          locale={locale}
          photos={
            /* Khung ảnh chuyến đi */
            <TripPhotosPanel
              tripId={tripId}
              tripName={trip.name}
              destination={trip.destination}
              initialPhotos={photos}
              isOwner={trip.currentUserRole === "OWNER"}
              uploadsEnabled={isPhotoStorageEnabled()}
            />
          }
        />
        {/* Dự báo thời tiết các ngày của chuyến đi */}
        <TripWeather
          tripId={tripId}
          destination={trip.destination}
          startDate={trip.startDate}
          endDate={trip.endDate}
        />
        {/* Vé, chỗ ở và mã đặt chỗ của chuyến đi */}
        <TripBookings
          tripId={tripId}
          currentUserId={user.id}
          isOwner={trip.currentUserRole === "OWNER"}
          initialBookings={bookings}
        />
        {/* Các bình chọn của chuyến đi */}
        <TripPolls
          tripId={tripId}
          currentUserId={user.id}
          isOwner={trip.currentUserRole === "OWNER"}
          members={members.map((member) => ({
            userId: member.userId,
            name: member.nickname ?? member.name ?? t.fallbackName.member,
          }))}
          initialPolls={polls}
        />
        {/* Danh sách việc cần chuẩn bị */}
        <TripChecklist
          tripId={tripId}
          currentUserId={user.id}
          isOwner={trip.currentUserRole === "OWNER"}
          members={members.map((member) => ({
            userId: member.userId,
            name: member.nickname ?? member.name ?? t.fallbackName.member,
          }))}
          initialItems={checklist}
        />
        {/* Nhật ký hoạt động của nhóm */}
        <TripActivity tripId={tripId} initialPage={activity} />
        <TripAttribution attribution={trip.attribution} locale={locale} />
      </PageContainer>
    </>
  );
}
