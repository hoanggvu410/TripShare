"use client";

import * as React from "react";
import {
  CalendarDays,
  MapPin,
  MapPinOff,
  PencilLine,
  RefreshCw,
  Route,
  TriangleAlert,
} from "lucide-react";

import type { PlanDraftDto } from "@/modules/community/domain/plan-draft";
import { PlanSnapshotView } from "@/modules/community/ui/detail/plan-snapshot-view";
import { CreateTripFromDraftDialog } from "@/modules/community/ui/draft/create-trip-from-draft-dialog";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { formatDayList, interestLabel } from "@/modules/community/ui/draft/plan-draft-options";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";

export interface PlanDraftPreviewProps {
  draft: PlanDraftDto;
  onRegenerate: () => void;
  onEditRequest: () => void;
  onCreated?: () => void;
  /** Moves focus to the title on mount (after generating, not on a restored draft). */
  autoFocus?: boolean;
}

const factClass =
  "inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold";

const UNPLACED_ID = "plan-draft-unplaced";

/** Dropped stops by day, days in ascending order, stops in the order the AI proposed them. */
/** Nhóm các địa điểm bị loại theo ngày. */
function droppedByDay(dropped: PlanDraftDto["dropped"]): Array<[number, PlanDraftDto["dropped"]]> {
  const days = new Map<number, PlanDraftDto["dropped"]>();
  for (const place of dropped) {
    days.set(place.dayIndex, [...(days.get(place.dayIndex) ?? []), place]);
  }
  return [...days.entries()].sort(([first], [second]) => first - second);
}

/**
 * The draft on day boards and a map, with what is missing. Stops the map could not place are
 * listed after the itinerary as suggestions to add by hand (plan 35 F-D6).
 */
/** Xem trước bản nháp lịch trình. */
export function PlanDraftPreview({
  draft,
  onRegenerate,
  onEditRequest,
  onCreated,
  autoFocus = false,
}: PlanDraftPreviewProps) {
  const locale = useLocale();
  const messages = draftMessages[locale];
  const t = messages.preview;
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (autoFocus) headingRef.current?.focus();
    // Only on mount: a new draft remounts the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCount = draft.snapshot.days.reduce((total, day) => total + day.items.length, 0);
  const uncovered = Object.entries(draft.interestCoverage)
    .filter(([, count]) => count === 0)
    .map(([interest]) => interestLabel(interest, locale));
  const emptyDays = [...new Set(draft.emptyDays)];
  const unplaced = droppedByDay(draft.dropped);
  const hasWarnings = draft.dropped.length > 0 || emptyDays.length > 0 || uncovered.length > 0;

  return (
    /* Khung xem trước bản nháp */
    <article className="pb-16" aria-labelledby="plan-draft-title">
      {/* Phần đầu bản nháp */}
      <header className="pb-10 pt-2">
        <Badge variant="yellow" className="text-sm">
          {t.badge}
        </Badge>
        <h1
          id="plan-draft-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-4 wrap-break-word font-display text-[2.5rem] font-extrabold leading-[0.95] tracking-[-0.04em] outline-none sm:text-[4rem]"
        >
          {draft.title}
        </h1>
        <ul className="mt-5 flex flex-wrap gap-2" aria-label={t.facts}>
          <li className={factClass}>
            <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-stamp" />
            <span className="min-w-0 wrap-break-word">{draft.destination}</span>
          </li>
          <li className={factClass}>
            <CalendarDays aria-hidden="true" className="size-3.5" />
            {messages.days(draft.snapshot.days.length)}
          </li>
          <li className={factClass}>
            <Route aria-hidden="true" className="size-3.5" />
            {messages.stops(stopCount)}
          </li>
        </ul>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Nút tạo chuyến đi từ bản nháp */}
          <CreateTripFromDraftDialog draft={draft} onCreated={onCreated} />
          {/* Nút Tạo lại */}
          <Button type="button" variant="secondary" size="lg" onClick={onRegenerate}>
            <RefreshCw aria-hidden="true" />
            {t.regenerate}
          </Button>
          {/* Nút Sửa yêu cầu */}
          <Button type="button" variant="ghost" size="lg" onClick={onEditRequest}>
            <PencilLine aria-hidden="true" />
            {t.edit}
          </Button>
        </div>
      </header>

      {hasWarnings ? (
        /* Khối những điều nên kiểm tra lại */
        <section
          aria-labelledby="plan-draft-warnings-heading"
          className="mb-7 rounded-card-lg border border-yellow/35 bg-yellow-soft p-6 sm:p-7"
        >
          <h2
            id="plan-draft-warnings-heading"
            className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-stamp" />
            {t.checkTitle}
          </h2>
          <div className="mt-4 grid gap-4 text-[0.9375rem] leading-7">
            {draft.dropped.length > 0 ? (
              <p>
                <span className="font-bold">{t.dropped(draft.dropped.length)}</span>{" "}
                {/* Link xem các địa điểm bị loại */}
                <a
                  href={`#${UNPLACED_ID}`}
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  {t.seeDropped(draft.dropped.length)}
                </a>
                .
              </p>
            ) : null}
            {emptyDays.length > 0 ? (
              <p>
                <span className="font-bold">
                  {t.emptyDays({ days: formatDayList(emptyDays, locale), count: emptyDays.length })}
                </span>{" "}
                {t.emptyDaysHelp}
              </p>
            ) : null}
            {uncovered.length > 0 ? (
              <p>
                <span className="font-bold">{t.uncovered(uncovered.join(", "))}</span>{" "}
                {t.uncoveredHelp}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <PlanSnapshotView snapshot={draft.snapshot} locale={locale} emptyDayMessage={t.emptyDay} />
      {unplaced.length > 0 ? (
        /* Khối địa điểm chưa đặt được lên bản đồ */
        <section
          id={UNPLACED_ID}
          aria-labelledby="plan-draft-unplaced-heading"
          className="mt-7 scroll-mt-24 rounded-card-lg bg-surface-muted p-6 sm:p-7"
        >
          <h2
            id="plan-draft-unplaced-heading"
            className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            <MapPinOff aria-hidden="true" className="size-5 shrink-0 text-stamp" />
            {t.unplacedTitle}
          </h2>
          <p className="mt-2 max-w-prose text-[0.9375rem] leading-7 text-muted-foreground">
            {t.unplacedBody}
          </p>
          <dl className="mt-4 grid gap-4 text-[0.9375rem] leading-7">
            {unplaced.map(([dayIndex, places]) => (
              <div key={dayIndex}>
                <dt className="font-bold">{messages.day(dayIndex)}</dt>
                {places.map((place, index) => (
                  <dd key={index} className="wrap-break-word">
                    {place.name}{" "}
                    <span className="text-muted-foreground">
                      — {place.reason === "TOO_FAR" ? t.tooFar(draft.destination) : t.notFound}
                    </span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {draft.snapshot.places.length > 0 ? (
        // Wave E (plan 34 E-D9): LocationIQ's free plan requires a visible link.
        <p className="mt-8 text-xs text-muted-foreground">
          {t.checkedWith} {/* Link ghi nguồn bản đồ */}
          <a
            href="https://locationiq.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            LocationIQ
          </a>{" "}
          {t.osm}
        </p>
      ) : null}
    </article>
  );
}
