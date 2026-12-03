import type { Metadata } from "next";
import { AssistantLauncher } from "@/modules/community/ui/assistant/assistant-launcher";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { calendarDateInZone } from "@/shared/format/date";
import { PageContainer } from "@/shared/layout/page-container";
import { isPlanDraftEnabled } from "@/shared/env/server";
import {
  EmptyTrips,
  getTripTiming,
  HappeningNowCard,
  TripRow,
  TripsPlanWithAiLink,
} from "@/modules/trips/ui/directory/trip-directory";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripsForUser } from "@/modules/trips/server";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { toLocale } from "@/shared/i18n/locales";

type TripsPageProps = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Chuyến đi của tôi. */
export async function generateMetadata({ params }: TripsPageProps): Promise<Metadata> {
  const t = tripPagesMessages[toLocale((await params).lang)].meta;
  return { title: t.myTrips, description: t.myTripsDescription };
}

const sectionTitle =
  "mb-4 flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]";

/** Trang danh sách chuyến đi của người dùng, chia theo thời gian. */
export default async function TripsPage({ params }: TripsPageProps) {
  const locale = toLocale((await params).lang);
  const t = tripPagesMessages[locale];
  const user = await requireCurrentUser();
  const trips = await listTripsForUser(user.id);
  const referenceDate = calendarDateInZone(new Date(), "Asia/Ho_Chi_Minh");
  /** Xác định thời điểm của một chuyến đi (sắp đi, đang đi, đã đi). */
  const timingOf = (trip: (typeof trips)[number]) => getTripTiming(trip, referenceDate);
  const ongoing = trips.filter((trip) => timingOf(trip) === "ongoing");
  const planDraftEnabled = isPlanDraftEnabled();
  const sections = [
    {
      key: "upcoming",
      label: t.list.upcoming,
      group: trips.filter((t) => timingOf(t) === "upcoming"),
    },
    {
      key: "completed",
      label: t.list.past,
      group: trips.filter((t) => timingOf(t) === "completed"),
    },
  ];
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/trips"
        newTripHref={trips.length ? "/trips/new" : undefined}
        profileHref="/profile"
        user={{
          id: user.id,
          name: user.name ?? t.fallbackName.traveler,
          avatarUrl: user.image ?? undefined,
        }}
      />
      <PageContainer as="main" className="pb-24">
        {/* Phần đầu trang Chuyến đi của tôi */}
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-2 pt-6 sm:pt-8">
          <div>
            <h1 className="font-display text-[2.75rem] font-extrabold leading-none tracking-[-0.03em] sm:text-[4.5rem]">
              {t.list.heading}
            </h1>
            <p className="mt-2.5 text-[1.0625rem] text-secondary-foreground">
              {trips.length
                ? t.list.summary({ count: trips.length, ongoing: ongoing.length })
                : t.list.nothingPlanned}
            </p>
          </div>
          {/* Wave A: the empty state below has its own Plan with AI link. */}
          {trips.length ? (
            /* Link Lập kế hoạch bằng AI */
            <TripsPlanWithAiLink planDraftEnabled={planDraftEnabled} locale={locale} />
          ) : null}
        </header>
        {trips.length ? (
          <>
            {ongoing.length ? (
              /* Khối chuyến đi đang diễn ra */
              <section className="mt-12" aria-labelledby="ongoing-trips-title">
                <h2 id="ongoing-trips-title" className={sectionTitle}>
                  {t.list.happeningNow}
                </h2>
                <div className="flex flex-col gap-4">
                  {ongoing.map((trip) => (
                    /* Thẻ chuyến đi đang diễn ra */
                    <HappeningNowCard
                      key={trip.id}
                      trip={trip}
                      referenceDate={referenceDate}
                      locale={locale}
                    />
                  ))}
                </div>
              </section>
            ) : null}
            {sections.map(({ key, label, group }) =>
              group.length ? (
                /* Khối một nhóm chuyến đi */
                <section key={key} className="mt-12" aria-labelledby={`${key}-trips-title`}>
                  <h2 id={`${key}-trips-title`} className={sectionTitle}>
                    {label}
                    <span className="rounded-full bg-surface-muted px-2 py-px font-sans text-xs font-bold text-secondary-foreground">
                      {group.length}
                    </span>
                  </h2>
                  <ul className="flex flex-col gap-4">
                    {group.map((trip) => (
                      <TripRow
                        key={trip.id}
                        trip={trip}
                        referenceDate={referenceDate}
                        locale={locale}
                      />
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
          </>
        ) : (
          <EmptyTrips createHref="/trips/new" planDraftEnabled={planDraftEnabled} locale={locale} />
        )}
      </PageContainer>
      {planDraftEnabled ? (
        /* Nút mở trợ lý AI */
        <AssistantLauncher
          signedIn
          signInHref={`/login?callbackUrl=${encodeURIComponent("/trips")}`}
        />
      ) : null}
    </>
  );
}
