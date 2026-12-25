"use client";

import * as React from "react";
import Link from "next/link";

import {
  offlineItineraryKey,
  type OfflineItinerary,
  parseOfflineItinerary,
} from "@/modules/planning/domain/offline-itinerary";
import { mapsAppLink } from "@/modules/planning/domain/route-sketch";
import { planningMessages } from "@/modules/planning/ui/messages";
import { OfflineDaySketch } from "@/modules/planning/ui/offline-day-sketch";
import { formatLocalDateTime } from "@/modules/trips/ui/bookings/booking-format";
import { formatDate, formatTimestamp } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { type Locale, localeFromCookieHeader } from "@/shared/i18n/locales";
import {
  deleteOfflineRecord,
  listOfflineRecords,
  offlineStoreSupported,
} from "@/shared/offline/offline-store";
import { Button, buttonVariants } from "@/shared/ui/button";

interface SavedTrip {
  savedAt: string;
  itinerary: OfflineItinerary;
}

type LoadState =
  { status: "loading" } | { status: "error" } | { status: "ready"; trips: SavedTrip[] };

/** Theo dõi trạng thái mạng của trình duyệt. */
function useOnline(): boolean {
  return React.useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** Theo dõi phần sau dấu # của địa chỉ (id chuyến đi đang mở). */
function useHash(): string {
  return React.useSyncExternalStore(
    (notify) => {
      window.addEventListener("hashchange", notify);
      return () => window.removeEventListener("hashchange", notify);
    },
    () => {
      try {
        return decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return "";
      }
    },
    () => "",
  );
}

/**
 * The page the service worker serves when there is no network. It is prerendered once per language
 * and cached, so the language the person chose is read from the cookie in the browser.
 */
/** Ngôn ngữ của người dùng: cookie nếu có, không thì ngôn ngữ của trang. */
function useReaderLocale(pageLocale: Locale): Locale {
  return React.useSyncExternalStore(
    () => () => undefined,
    () => localeFromCookieHeader(document.cookie) ?? pageLocale,
    () => pageLocale,
  );
}

/** Đọc các chuyến đi đã lưu trên thiết bị. */
async function loadSavedTrips(): Promise<SavedTrip[]> {
  if (!offlineStoreSupported()) return [];
  const records = await listOfflineRecords<unknown>();
  return records.flatMap((record) => {
    const itinerary = parseOfflineItinerary(record.value);
    return itinerary && record.key === offlineItineraryKey(itinerary.tripId)
      ? [{ savedAt: record.savedAt, itinerary }]
      : [];
  });
}

/** Một chuyến đi đã lưu, từng ngày và điểm dừng. */
function SavedItinerary({ trip, locale }: { trip: SavedTrip; locale: Locale }) {
  const t = planningMessages[locale].offline;
  const { itinerary } = trip;
  return (
    <article className="space-y-6">
      <header className="space-y-1">
        <h2 className="font-display text-3xl font-extrabold leading-tight">{itinerary.name}</h2>
        <p className="text-muted-foreground">{itinerary.destination}</p>
        <p className="text-sm text-muted-foreground">
          {t.savedAt(formatTimestamp(locale, trip.savedAt, "datetime"))} · {t.stale}
        </p>
      </header>
      {itinerary.bookings && itinerary.bookings.length > 0 ? (
        /* Các đặt chỗ đã lưu: vé, chỗ ở, mã đặt chỗ */
        <section aria-labelledby="offline-bookings" className="space-y-2">
          <h3 id="offline-bookings" className="text-lg font-bold">
            {t.bookings}
          </h3>
          <ul className="space-y-2">
            {itinerary.bookings.map((booking, index) => (
              <li key={index} className="rounded-control border border-border bg-surface p-3">
                <p className="font-semibold">{booking.title}</p>
                {booking.startsAt ? (
                  <p className="text-sm text-secondary-foreground">
                    {formatLocalDateTime(locale, booking.startsAt)}
                    {booking.endsAt ? ` – ${formatLocalDateTime(locale, booking.endsAt)}` : ""}
                  </p>
                ) : null}
                {booking.confirmationCode ? (
                  <p className="text-sm">
                    {t.code}:{" "}
                    <code className="font-mono font-bold tracking-wider">
                      {booking.confirmationCode}
                    </code>
                  </p>
                ) : null}
                {booking.address ? (
                  <p className="text-sm text-muted-foreground">{booking.address}</p>
                ) : null}
                {booking.notes ? <p className="mt-1 text-sm">{booking.notes}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {itinerary.days.length === 0 ? <p>{t.noStops}</p> : null}
      {itinerary.days.map((day) => (
        <section key={day.dayIndex} aria-labelledby={`day-${day.dayIndex}`} className="space-y-2">
          <h3 id={`day-${day.dayIndex}`} className="text-lg font-bold">
            {t.day(day.dayIndex)} · {formatDate(locale, day.date)}
          </h3>
          {day.notes ? (
            <p className="text-sm text-secondary-foreground">
              <span className="font-semibold">{t.notes}: </span>
              {day.notes}
            </p>
          ) : null}
          {day.stops.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.noStops}</p>
          ) : (
            <>
              {/* Sơ đồ các điểm dừng trong ngày (từ 2 điểm trở lên), vẽ từ tọa độ đã lưu */}
              {day.stops.length > 1 ? (
                <figure className="space-y-1">
                  <OfflineDaySketch
                    stops={day.stops}
                    label={t.sketchLabel(day.dayIndex, day.stops.length)}
                  />
                  <figcaption className="text-xs text-muted-foreground">{t.sketchNote}</figcaption>
                </figure>
              ) : null}
              <ol className="space-y-2">
                {day.stops.map((stop, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-3 rounded-control border border-border bg-surface p-3"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        <span className="text-muted-foreground">
                          {stop.startTime ?? t.anyTime} ·{" "}
                        </span>
                        {stop.name}
                      </p>
                      {stop.address ? (
                        <p className="text-sm text-muted-foreground">{stop.address}</p>
                      ) : null}
                      {stop.notes ? <p className="mt-1 text-sm">{stop.notes}</p> : null}
                      {/* Link mở điểm dừng trong ứng dụng bản đồ */}
                      <a
                        href={mapsAppLink(stop)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t.openInMapsLabel(stop.name)}
                        className="mt-1 inline-flex min-h-10 items-center text-sm font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        {t.openInMaps}
                      </a>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      ))}
    </article>
  );
}

/** Danh sách các chuyến đi đã lưu để đọc khi không có mạng. */
export function OfflineTrips() {
  const locale = useReaderLocale(useLocale());
  const t = planningMessages[locale].offline;
  const online = useOnline();
  const selected = useHash();
  const [state, setState] = React.useState<LoadState>({ status: "loading" });

  React.useEffect(() => {
    let cancelled = false;
    loadSavedTrips().then(
      (trips) => {
        if (!cancelled) setState({ status: "ready", trips });
      },
      () => {
        if (!cancelled) setState({ status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  /** Xóa một chuyến đi khỏi thiết bị rồi bỏ nó khỏi danh sách. */
  async function remove(tripId: string) {
    try {
      await deleteOfflineRecord(offlineItineraryKey(tripId));
      setState((current) =>
        current.status === "ready"
          ? {
              status: "ready",
              trips: current.trips.filter((trip) => trip.itinerary.tripId !== tripId),
            }
          : current,
      );
    } catch {
      setState({ status: "error" });
    }
  }

  const open =
    state.status === "ready"
      ? state.trips.find((trip) => trip.itinerary.tripId === selected)
      : null;
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl font-extrabold leading-tight">{t.title}</h1>
      {/* Thông báo tình trạng mạng */}
      <p
        role="status"
        className="rounded-control border border-border bg-surface-muted px-4 py-3 text-sm"
      >
        {online ? t.onlineNow : t.offlineNow}
      </p>
      {state.status === "loading" ? <p role="status">{t.loading}</p> : null}
      {state.status === "error" ? <p role="alert">{t.loadFailed}</p> : null}
      {state.status === "ready" && state.trips.length === 0 ? <p>{t.empty}</p> : null}
      {open ? (
        <div className="space-y-4">
          {/* Link về danh sách */}
          <a href="#" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {t.back}
          </a>
          <SavedItinerary trip={open} locale={locale} />
        </div>
      ) : null}
      {state.status === "ready" && !open && state.trips.length > 0 ? (
        <ul className="space-y-3" aria-label={t.title}>
          {state.trips.map((trip) => (
            <li
              key={trip.itinerary.tripId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface p-4"
            >
              <div className="min-w-0">
                <p className="wrap-break-word font-semibold">{trip.itinerary.name}</p>
                <p className="text-sm text-muted-foreground">{trip.itinerary.destination}</p>
                <p className="text-xs text-muted-foreground">
                  {t.savedAt(formatTimestamp(locale, trip.savedAt, "datetime"))}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {/* Link mở chuyến đi đã lưu */}
                <a
                  href={`#${encodeURIComponent(trip.itinerary.tripId)}`}
                  aria-label={t.openTrip(trip.itinerary.name)}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {t.open}
                </a>
                {/* Nút xóa chuyến đi khỏi thiết bị */}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t.removeTrip(trip.itinerary.name)}
                  onClick={() => void remove(trip.itinerary.tripId)}
                >
                  {t.remove}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {online ? (
        /* Link về các chuyến đi của tôi (chỉ khi có mạng) */
        <Link href="/trips" className={buttonVariants({ variant: "secondary" })}>
          {t.myTrips}
        </Link>
      ) : null}
    </div>
  );
}
