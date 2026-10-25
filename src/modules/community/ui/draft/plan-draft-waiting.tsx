"use client";

import * as React from "react";
import { LoaderCircle } from "lucide-react";

import { pluralize } from "@/modules/community/ui/draft/plan-draft-options";
import { Button } from "@/shared/ui/button";

export interface PlanDraftWaitingProps {
  destination: string;
  days: number;
  onCancel: () => void;
}

/** Skeleton day boards while the draft is generated; Cancel aborts the request. */
export function PlanDraftWaiting({ destination, days, onCancel }: PlanDraftWaitingProps) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => headingRef.current?.focus(), []);

  return (
    <section aria-labelledby="plan-draft-waiting-heading" className="pb-16">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div role="status" className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
            Usually takes under a minute
          </p>
          <h1
            id="plan-draft-waiting-heading"
            ref={headingRef}
            tabIndex={-1}
            className="mt-2 break-words font-display text-4xl font-extrabold leading-none tracking-[-0.03em] outline-none sm:text-5xl"
          >
            Drafting {pluralize(days, "day")} in {destination}…
          </h1>
          <p className="mt-3 max-w-[60ch] text-secondary-foreground">
            We ask the AI for a plan, then check every place on the map.
          </p>
        </div>
        <Button type="button" variant="secondary" size="lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <div
        aria-hidden="true"
        className="mt-10 grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]"
      >
        <ol className="space-y-4">
          {Array.from({ length: Math.min(days, 3) }, (_, day) => (
            <li key={day} className="rounded-card-lg bg-board p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 min-w-10 items-center justify-center rounded-control bg-board-raised px-2 font-condensed text-xl font-extrabold text-board-accent">
                  {day + 1}
                </span>
                <span className="h-5 w-28 rounded-control bg-board-raised" />
              </div>
              <div className="mt-5 space-y-2">
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="h-16 animate-pulse rounded-card bg-board-raised motion-reduce:animate-none"
                    style={{ animationDelay: `${row * 150}ms` }}
                  />
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="h-72 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none sm:h-80 xl:h-96" />
      </div>
    </section>
  );
}
