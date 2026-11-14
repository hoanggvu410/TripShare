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
import {
  formatDayList,
  interestLabel,
  pluralize,
} from "@/modules/community/ui/draft/plan-draft-options";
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
export function PlanDraftPreview({
  draft,
  onRegenerate,
  onEditRequest,
  onCreated,
  autoFocus = false,
}: PlanDraftPreviewProps) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (autoFocus) headingRef.current?.focus();
    // Only on mount: a new draft remounts the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCount = draft.snapshot.days.reduce((total, day) => total + day.items.length, 0);
  const uncovered = Object.entries(draft.interestCoverage)
    .filter(([, count]) => count === 0)
    .map(([interest]) => interestLabel(interest));
  const emptyDays = [...new Set(draft.emptyDays)];
  const unplaced = droppedByDay(draft.dropped);
  const hasWarnings = draft.dropped.length > 0 || emptyDays.length > 0 || uncovered.length > 0;

  return (
    <article className="pb-16" aria-labelledby="plan-draft-title">
      <header className="pb-10 pt-2">
        <Badge variant="yellow" className="text-sm">
          AI draft — check opening hours before you go
        </Badge>
        <h1
          id="plan-draft-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-4 break-words font-display text-[2.5rem] font-extrabold leading-[0.95] tracking-[-0.04em] outline-none sm:text-[4rem]"
        >
          {draft.title}
        </h1>
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Draft facts">
          <li className={factClass}>
            <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-stamp" />
            <span className="min-w-0 break-words">{draft.destination}</span>
          </li>
          <li className={factClass}>
            <CalendarDays aria-hidden="true" className="size-3.5" />
            {pluralize(draft.snapshot.days.length, "day")}
          </li>
          <li className={factClass}>
            <Route aria-hidden="true" className="size-3.5" />
            {pluralize(stopCount, "stop")}
          </li>
        </ul>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <CreateTripFromDraftDialog draft={draft} onCreated={onCreated} />
          <Button type="button" variant="secondary" size="lg" onClick={onRegenerate}>
            <RefreshCw aria-hidden="true" />
            Generate again
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={onEditRequest}>
            <PencilLine aria-hidden="true" />
            Edit request
          </Button>
        </div>
      </header>

      {hasWarnings ? (
        <section
          aria-labelledby="plan-draft-warnings-heading"
          className="mb-7 rounded-card-lg border border-yellow/35 bg-yellow-soft p-6 sm:p-7"
        >
          <h2
            id="plan-draft-warnings-heading"
            className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-stamp" />
            Check before you create
          </h2>
          <div className="mt-4 grid gap-4 text-[0.9375rem] leading-7">
            {draft.dropped.length > 0 ? (
              <p>
                <span className="font-bold">
                  {pluralize(draft.dropped.length, "suggested place")} couldn&apos;t be placed on
                  the map.
                </span>{" "}
                <a
                  href={`#${UNPLACED_ID}`}
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  See {draft.dropped.length === 1 ? "it" : "them"} after the itinerary
                </a>
                .
              </p>
            ) : null}
            {emptyDays.length > 0 ? (
              <p>
                <span className="font-bold">
                  {formatDayList(emptyDays)} {emptyDays.length === 1 ? "has" : "have"} no stops
                  left.
                </span>{" "}
                Generate again, or add places after you create the trip.
              </p>
            ) : null}
            {uncovered.length > 0 ? (
              <p>
                <span className="font-bold">No stops for {uncovered.join(", ")}.</span> Generate
                again, or add your own after you create the trip.
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <PlanSnapshotView
        snapshot={draft.snapshot}
        emptyDayMessage="No stops left on this day. Add places after you create the trip."
      />
      {unplaced.length > 0 ? (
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
            Suggested, but not on the map
          </h2>
          <p className="mt-2 max-w-prose text-[0.9375rem] leading-7 text-muted-foreground">
            The AI also suggested these places, but we couldn&apos;t place them on the map, so they
            aren&apos;t in the itinerary. Add them yourself after you create the trip.
          </p>
          <dl className="mt-4 grid gap-4 text-[0.9375rem] leading-7">
            {unplaced.map(([dayIndex, places]) => (
              <div key={dayIndex}>
                <dt className="font-bold">Day {dayIndex}</dt>
                {places.map((place, index) => (
                  <dd key={index} className="break-words">
                    {place.name}{" "}
                    <span className="text-muted-foreground">
                      —{" "}
                      {place.reason === "TOO_FAR"
                        ? `too far from ${draft.destination}`
                        : "not found on the map"}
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
          Places checked with{" "}
          <a
            href="https://locationiq.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            LocationIQ
          </a>{" "}
          and OpenStreetMap · © OpenStreetMap contributors
        </p>
      ) : null}
    </article>
  );
}
