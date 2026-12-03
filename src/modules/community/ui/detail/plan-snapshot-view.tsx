import { NotebookText } from "lucide-react";

import { detailMessages } from "@/modules/community/ui/detail/messages";
import { PublicPlanMap } from "@/modules/community/ui/detail/public-plan-map";
import type { PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import { formatCount } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";

const BULLET = /^\s*[-•*]\s+/;

/** Trip notes as a bullet list when every line starts with "-", "•" or "*", otherwise as text. */
/** Hiển thị ghi chú của chuyến đi. */
export function TripNotes({ notes }: { notes: string }) {
  const lines = notes.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length > 1 && lines.every((line) => BULLET.test(line))) {
    return (
      <ul className="mt-4 list-disc space-y-2 pl-6 text-[0.9375rem] leading-7">
        {lines.map((line, index) => (
          <li key={index}>{line.replace(BULLET, "")}</li>
        ))}
      </ul>
    );
  }
  return <p className="mt-4 whitespace-pre-line text-[0.9375rem] leading-7">{notes}</p>;
}

export interface PlanSnapshotViewProps {
  snapshot: PublicPlanSnapshotV1;
  /** Shown on a day board without stops. */
  emptyDayMessage?: string;
  /** Wave J: Server Component callers pass the page's `[lang]`; English when omitted. */
  locale?: Locale;
}

/**
 * The read-only body of a plan snapshot: trip notes, the day-by-day departure boards and the map.
 * Shared by the public plan page and the AI draft preview (AI-01 F1).
 */
/** Hiển thị lịch trình theo ngày của bản công khai. */
export function PlanSnapshotView({
  snapshot,
  emptyDayMessage,
  locale = "en",
}: PlanSnapshotViewProps) {
  const t = detailMessages[locale].snapshot;
  const placeByKey = new Map(snapshot.places.map((place) => [place.key, place]));
  const stopCount = snapshot.days.reduce((total, day) => total + day.items.length, 0);

  return (
    <>
      {snapshot.notes ? (
        /* Khối ghi chú chuyến đi */
        <section
          aria-labelledby="trip-notes-heading"
          className="mb-7 rounded-card-lg bg-surface-muted p-6 sm:p-7"
        >
          <h2
            id="trip-notes-heading"
            className="font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            {t.tripNotes}
          </h2>
          <TripNotes notes={snapshot.notes} />
        </section>
      ) : null}

      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]">
        {/* Khối lịch trình theo ngày */}
        <section aria-labelledby="itinerary-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="itinerary-heading"
              className="font-display text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-[2rem]"
            >
              {t.dayByDay}
            </h2>
            <span className="text-sm text-muted-foreground">
              {formatCount(locale, snapshot.days.length, { en: ["day", "days"], vi: "ngày" })} ·{" "}
              {formatCount(locale, stopCount, { en: ["stop", "stops"], vi: "điểm dừng" })}
            </span>
          </div>

          <ol className="mt-4 space-y-4">
            {snapshot.days.map((day) => (
              <li key={day.dayIndex}>
                {/* Each day is a departure board (UI-02 motif). */}
                <div className="rounded-card-lg bg-board p-5 text-board-foreground sm:p-6">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-control bg-board-raised px-2 font-condensed text-xl font-extrabold text-board-accent">
                      {day.dayIndex}
                    </span>
                    <h3 className="font-display text-xl font-bold tracking-tight">
                      {t.day(day.dayIndex)}
                    </h3>
                  </div>

                  {day.notes ? (
                    <p className="mt-4 flex items-start gap-2 rounded-control bg-board-raised p-3 text-sm leading-6 text-board-muted">
                      <NotebookText
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0 text-board-accent"
                      />
                      <span>{day.notes}</span>
                    </p>
                  ) : null}

                  {day.items.length > 0 ? (
                    <ol className="mt-5 space-y-2">
                      {[...day.items]
                        .sort((first, second) => first.order - second.order)
                        .map((item, index) => {
                          const place = placeByKey.get(item.placeKey);
                          return (
                            <li
                              key={`${day.dayIndex}:${item.order}:${item.placeKey}`}
                              className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 rounded-card bg-board-raised p-4 motion-safe:animate-[board-flip_.45s_both] sm:grid-cols-[5.5rem_minmax(0,1fr)]"
                              style={{ animationDelay: `${index * 70}ms` }}
                            >
                              {item.startTime ? (
                                <time
                                  dateTime={item.startTime}
                                  className="font-condensed text-2xl font-extrabold leading-none text-board-accent sm:text-3xl"
                                >
                                  {item.startTime}
                                </time>
                              ) : (
                                <span className="font-condensed text-2xl font-extrabold leading-none text-board-muted sm:text-3xl">
                                  <span className="sr-only">{t.stop}</span>
                                  {index + 1}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="font-display text-lg font-bold leading-6 tracking-tight">
                                  {place?.name ?? t.placeUnavailable}
                                </p>
                                {place?.address ? (
                                  <p className="mt-1 text-xs leading-5 text-board-muted">
                                    {place.address}
                                  </p>
                                ) : null}
                                {place?.category ? (
                                  <span className="mt-2 inline-flex rounded-full bg-board px-2.5 py-1 text-xs font-semibold text-board-muted">
                                    {place.category}
                                  </span>
                                ) : null}
                                {item.notes ? (
                                  <p className="mt-2 whitespace-pre-line text-[0.9375rem] leading-7 text-board-foreground">
                                    {item.notes}
                                  </p>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                    </ol>
                  ) : (
                    <p className="mt-5 rounded-control bg-board-raised p-4 text-sm text-board-muted">
                      {emptyDayMessage ?? t.noPlacesShared}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Cột bản đồ */}
        <aside className="space-y-4 xl:sticky xl:top-24" aria-label={t.mapRegion}>
          <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em]">{t.map}</h2>
          {/* Bản đồ của plan */}
          <PublicPlanMap places={snapshot.places} />
        </aside>
      </div>
    </>
  );
}
