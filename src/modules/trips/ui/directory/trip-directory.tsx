import Link from "next/link";
import { ArrowUpRight, MapPin, Plus, Sparkles } from "lucide-react";

import { tripsMessages } from "@/modules/trips/ui/messages";
import { formatCalendarRange } from "@/shared/format/date";
import { INTL_LOCALE, type Locale } from "@/shared/i18n/locales";
import { Button } from "@/shared/ui/button";
import { TripCover, type CoverPhoto } from "@/shared/ui/trip-cover";
import { cn } from "@/shared/utils";

export interface TripListItem {
  id: string;
  name: string;
  description: string | null;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "VIEW" | "EDIT";
  role: "OWNER" | "MEMBER";
  /** Curated cover key (M9-F5); `null` or an unknown key shows the destination marble. */
  coverKey: string | null;
  /** Wave D: the Trip's first photo; wins over the catalog cover. */
  coverPhoto?: CoverPhoto | null;
}

export type TripTiming = "ongoing" | "upcoming" | "completed";

/** Định dạng khoảng ngày của chuyến đi. */
export function formatTripDates(startDate: string, endDate: string, locale: Locale = "en") {
  return formatCalendarRange(startDate, endDate, locale);
}

/** Xác định chuyến đi sắp tới, đang đi hay đã qua. */
export function getTripTiming(trip: TripListItem, referenceDate: string): TripTiming {
  const day = referenceDate.slice(0, 10);
  if (day < trip.startDate.slice(0, 10)) return "upcoming";
  if (day > trip.endDate.slice(0, 10)) return "completed";
  return "ongoing";
}

/** Tính số ngày giữa hai ngày. */
function dayNumber(fromDate: string, toDate: string) {
  return Math.round(
    (Date.parse(`${toDate.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${fromDate.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
}

/** The stub's big figure and its unit, e.g. 50 + "days to go", or "Day 2" + "of 4". */
/** Nội dung cuống vé của chuyến đi. */
export function getTripStub(trip: TripListItem, referenceDate: string, locale: Locale = "en") {
  const t = tripsMessages[locale].directory;
  const timing = getTripTiming(trip, referenceDate);
  if (timing === "upcoming") {
    const days = dayNumber(referenceDate, trip.startDate);
    return { timing, figure: String(days), unit: t.daysToGo(days) };
  }
  if (timing === "ongoing") {
    const day = dayNumber(trip.startDate, referenceDate) + 1;
    const total = dayNumber(trip.startDate, trip.endDate) + 1;
    return { timing, figure: t.day(day), unit: t.ofTotal(total) };
  }
  return { timing, figure: "", unit: t.completed };
}

/** Dòng điểm đến của chuyến đi. */
function TripMeta({ trip, locale }: { trip: TripListItem; locale: Locale }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-secondary-foreground">
      <MapPin className="size-3.5 shrink-0 text-stamp" aria-hidden="true" />
      <span>{tripsMessages[locale].directory.to}</span>
      <span className="font-semibold text-foreground">{trip.destination}</span>
      <span aria-hidden="true">·</span>
      <span>{formatTripDates(trip.startDate, trip.endDate, locale)}</span>
    </span>
  );
}

/** A trip drawn as a travel ticket (UI-02): the trip on the main part, its timing on the stub. */
/** Một dòng chuyến đi trong danh sách. */
export function TripRow({
  trip,
  referenceDate,
  locale = "en",
}: {
  trip: TripListItem;
  referenceDate: string;
  locale?: Locale;
}) {
  const t = tripsMessages[locale].directory;
  const stub = getTripStub(trip, referenceDate, locale);
  return (
    <li>
      {/* Link mở chuyến đi */}
      <Link
        href={`/trips/${trip.id}`}
        aria-label={t.openTrip({ name: trip.name })}
        className="group grid grid-cols-[74px_minmax(0,1fr)] items-center gap-x-4 rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] outline-none transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transform-none sm:grid-cols-[88px_minmax(0,1fr)_15.625rem] sm:gap-x-5"
      >
        <TripCover
          coverKey={trip.coverKey}
          photo={trip.coverPhoto}
          destination={trip.destination}
          size={800}
          sizes="88px"
          className={cn(
            "my-3 ml-3 size-[74px] rounded-control sm:my-3.5 sm:ml-3.5 sm:size-[88px]",
            stub.timing === "completed" && "grayscale-[35%]",
          )}
        />
        <span className="min-w-0 py-3 pr-4 sm:py-5">
          <span className="block font-display text-xl font-extrabold leading-tight tracking-tight text-foreground group-hover:text-primary sm:text-2xl">
            {trip.name}
          </span>
          <TripMeta trip={trip} locale={locale} />
          {trip.description ? (
            <span className="mt-1 block truncate text-[0.8125rem] text-muted-foreground">
              {trip.description}
            </span>
          ) : null}
        </span>
        <span className="ticket-stub relative col-span-2 grid min-h-16 place-content-center rounded-b-card-lg px-14 py-3 sm:col-span-1 sm:h-full sm:rounded-bl-none sm:rounded-r-card-lg sm:pl-[1.625rem] sm:pr-[2.875rem]">
          <span
            aria-hidden="true"
            className="absolute -left-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-left-3.5 sm:-top-[13px]"
          />
          <span
            aria-hidden="true"
            className="absolute -right-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-bottom-[13px] sm:-left-3.5 sm:right-auto sm:top-auto"
          />
          {stub.timing === "completed" ? (
            <span className="-rotate-[8deg] rounded-xl px-3.5 py-1.5 font-condensed text-xl font-extrabold text-stamp shadow-[inset_0_0_0_3px_var(--stamp)] sm:text-[1.625rem]">
              {stub.unit}
            </span>
          ) : (
            <span className="grid grid-flow-col items-baseline gap-2.5">
              <span className="inline-block -rotate-[7deg] font-condensed text-5xl font-extrabold leading-none tracking-[-0.03em] transition-transform duration-200 group-hover:-rotate-2 motion-reduce:transform-none sm:text-[4.5rem]">
                {stub.figure}
              </span>
              <span className="whitespace-nowrap font-condensed text-[1.375rem] font-extrabold leading-none">
                {stub.unit}
              </span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** The one loud block on My Trips: the trip happening right now, drawn as a departure board. */
/** Thẻ chuyến đi đang diễn ra. */
export function HappeningNowCard({
  trip,
  referenceDate,
  locale = "en",
}: {
  trip: TripListItem;
  referenceDate: string;
  locale?: Locale;
}) {
  const t = tripsMessages[locale].directory;
  const stub = getTripStub(trip, referenceDate, locale);
  const weekday = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : INTL_LOCALE[locale], {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(`${referenceDate.slice(0, 10)}T00:00:00Z`));
  return (
    /* Link mở chuyến đi */
    <Link
      href={`/trips/${trip.id}`}
      aria-label={t.openTrip({ name: trip.name })}
      className="group grid gap-5 rounded-card-lg bg-board p-5 text-board-foreground outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transform-none sm:p-8 lg:grid-cols-[minmax(0,1fr)_23.75rem] lg:gap-8"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-board-muted">
          {stub.figure} {stub.unit} · {weekday}
        </span>
        <span className="mt-2 block font-display text-4xl font-extrabold leading-none tracking-[-0.03em] sm:text-[3.25rem]">
          {trip.name}
        </span>
        <span className="mt-3 block text-board-muted">
          {t.to} {trip.destination} · {formatTripDates(trip.startDate, trip.endDate, locale)}
        </span>
        <span className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-control bg-board-raised px-[1.125rem] py-3.5">
          <span className="font-condensed text-[1.625rem] font-extrabold leading-none">
            {t.todaysPlan}
          </span>
          <ArrowUpRight
            className="size-6 text-board-accent transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </span>
      <TripCover
        coverKey={trip.coverKey}
        photo={trip.coverPhoto}
        destination={trip.destination}
        size={800}
        sizes="(min-width: 1024px) 380px, 100vw"
        className="order-first h-40 rounded-[1.125rem] lg:order-none lg:h-auto lg:min-h-64"
      />
    </Link>
  );
}

/** Màn hình khi chưa có chuyến đi nào. */
export function EmptyTrips({
  createHref,
  planDraftEnabled = false,
  locale = "en",
}: {
  createHref: string;
  /** AI-01: adds "Plan with AI"; the page passes the server flag. */
  planDraftEnabled?: boolean;
  locale?: Locale;
}) {
  const t = tripsMessages[locale].directory;
  return (
    /* Khối khi chưa có chuyến đi */
    <section
      className="mt-10 grid items-center gap-8 rounded-[1.75rem] bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)] sm:p-12 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:gap-12"
      aria-labelledby="empty-trips-title"
    >
      <div>
        <h2
          id="empty-trips-title"
          className="font-display text-4xl font-extrabold tracking-tight sm:text-[2.75rem]"
        >
          {t.emptyTitle}
        </h2>
        <p className="mb-6 mt-3.5 max-w-[34ch] text-lg text-secondary-foreground">{t.emptyBody}</p>
        <div className="flex flex-wrap gap-3">
          {/* Nút Tạo chuyến đi */}
          <Button asChild size="lg">
            <Link href={createHref}>
              <Plus aria-hidden="true" />
              {t.startTrip}
            </Link>
          </Button>
          {planDraftEnabled ? (
            /* Nút Lập kế hoạch bằng AI */
            <Button asChild variant="outline" size="lg">
              <Link href="/trips/new/draft">
                <Sparkles aria-hidden="true" />
                {t.planWithAi}
              </Link>
            </Button>
          ) : null}
          {/* Nút xem Khám phá */}
          <Button asChild variant="secondary" size="lg">
            <Link href="/discover">{t.browseExplore}</Link>
          </Button>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="flex h-44 -rotate-2 flex-col justify-center gap-2 rounded-[1.375rem] border-2 border-dashed border-border-strong p-7 text-secondary-foreground"
      >
        <span className="font-condensed text-3xl font-extrabold">{t.firstTicket}</span>
        <span className="text-sm text-muted-foreground">{t.firstTicketHint}</span>
      </div>
    </section>
  );
}

/**
 * Wave A: "Plan with AI" in the My Trips header once the list has trips (the empty state has its
 * own). Renders nothing unless the page passes the server flag.
 */
/** Link Lập kế hoạch bằng AI. */
export function TripsPlanWithAiLink({
  planDraftEnabled = false,
  locale = "en",
}: {
  planDraftEnabled?: boolean;
  locale?: Locale;
}) {
  if (!planDraftEnabled) return null;
  return (
    /* Nút Lập kế hoạch bằng AI */
    <Button asChild variant="outline">
      <Link href="/trips/new/draft">
        <Sparkles aria-hidden="true" />
        {tripsMessages[locale].directory.planWithAi}
      </Link>
    </Button>
  );
}
