import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, NotebookText, Route } from "lucide-react";

import { PublicPlanMap } from "@/modules/community/ui/detail/public-plan-map";
import { ClonePlanDialog } from "@/modules/community/ui/detail/clone-plan-dialog";
import { LocalTime } from "@/shared/format/local-time";
import { Avatar } from "@/shared/ui/avatar";
import { TripCover } from "@/shared/ui/trip-cover";
import { getCover } from "@/shared/covers/catalog";
import type { PublicPlanDetailDto } from "@/modules/community/domain/dto";

export interface PublicPlanDetailProps {
  plan: PublicPlanDetailDto;
  isAuthenticated: boolean;
}

function PublishedBy({ plan }: Pick<PublicPlanDetailProps, "plan">) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2.5">
        <Avatar name={plan.author.name} size="default" aria-hidden="true" />
        <div>
          <p className="font-bold">{plan.author.name}</p>
          <p className="text-[0.8125rem] text-muted-foreground">
            Published <LocalTime value={plan.publishedAt} />
          </p>
        </div>
      </div>
    </div>
  );
}

const BULLET = /^\s*[-•*]\s+/;

/** Trip notes as a bullet list when every line starts with "-", "•" or "*", otherwise as text. */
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

export function PublicPlanDetail({ plan, isAuthenticated }: PublicPlanDetailProps) {
  const placeByKey = new Map(plan.snapshot.places.map((place) => [place.key, place]));
  const cover = getCover(plan.coverKey);
  const stopCount = plan.snapshot.days.reduce((total, day) => total + day.items.length, 0);

  return (
    <article className="pb-16">
      <Link
        href="/discover"
        className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-control text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to Explore
      </Link>
      <header className="grid items-center gap-8 pb-10 pt-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:pb-14">
        <div className="min-w-0">
          <h1 className="break-words font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[4.5rem]">
            {plan.title}
          </h1>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Itinerary facts">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <MapPin aria-hidden="true" className="size-3.5 text-stamp" />
              {plan.destination}
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <Route aria-hidden="true" className="size-3.5" />
              {stopCount} {stopCount === 1 ? "stop" : "stops"}
            </li>
          </ul>
          {plan.description ? (
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-secondary-foreground">
              {plan.description}
            </p>
          ) : null}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <ClonePlanDialog
              publicPlanId={plan.id}
              title={plan.title}
              destination={plan.destination}
              durationDays={plan.durationDays}
              isAuthenticated={isAuthenticated}
            />
          </div>
          <div className="mt-7 border-t border-border pt-5">
            <PublishedBy plan={plan} />
          </div>
        </div>
        {/* M9-F5: a postcard only when the plan has a catalog cover; without one the header
            stays text only. A missing photo file falls back to the marble inside the frame. */}
        {cover ? (
          <figure className="order-first bg-surface p-3.5 pb-4 shadow-card lg:order-none lg:rotate-2">
            <TripCover
              coverKey={plan.coverKey}
              destination={plan.destination}
              size={1600}
              describe
              loading="eager"
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="aspect-[4/3] w-full"
            />
            <figcaption className="mt-2.5 text-[0.8125rem] text-muted-foreground">
              {cover.label}
            </figcaption>
          </figure>
        ) : null}
      </header>

      {plan.snapshot.notes ? (
        <section
          aria-labelledby="trip-notes-heading"
          className="mb-7 rounded-card-lg bg-surface-muted p-6 sm:p-7"
        >
          <h2
            id="trip-notes-heading"
            className="font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            Trip notes
          </h2>
          <TripNotes notes={plan.snapshot.notes} />
        </section>
      ) : null}

      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]">
        <section aria-labelledby="itinerary-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="itinerary-heading"
              className="font-display text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-[2rem]"
            >
              Day by day
            </h2>
            <span className="text-sm text-muted-foreground">
              {plan.snapshot.days.length} {plan.snapshot.days.length === 1 ? "day" : "days"} ·{" "}
              {stopCount} {stopCount === 1 ? "stop" : "stops"}
            </span>
          </div>

          <ol className="mt-4 space-y-4">
            {plan.snapshot.days.map((day) => (
              <li key={day.dayIndex}>
                {/* Each day is a departure board (UI-02 motif). */}
                <div className="rounded-card-lg bg-board p-5 text-board-foreground sm:p-6">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-control bg-board-raised px-2 font-condensed text-xl font-extrabold text-board-accent">
                      {day.dayIndex}
                    </span>
                    <h3 className="font-display text-xl font-bold tracking-tight">
                      Day {day.dayIndex}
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
                                  <span className="sr-only">Stop </span>
                                  {index + 1}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="font-display text-lg font-bold leading-6 tracking-tight">
                                  {place?.name ?? "Place details unavailable"}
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
                      No places shared
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-24" aria-label="Itinerary map">
          <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Map</h2>
          <PublicPlanMap places={plan.snapshot.places} />
        </aside>
      </div>
    </article>
  );
}
