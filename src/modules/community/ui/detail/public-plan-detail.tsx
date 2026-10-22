import Link from "next/link";
import { ArrowLeft, CalendarDays, Clock3, MapPin, NotebookText, Route } from "lucide-react";

import { PublicPlanMap } from "@/modules/community/ui/detail/public-plan-map";
import { ClonePlanDialog } from "@/modules/community/ui/detail/clone-plan-dialog";
import { LocalTime } from "@/shared/format/local-time";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Card } from "@/shared/ui/card";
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
          <p className="text-sm font-semibold">{plan.author.name}</p>
          <p className="text-xs text-muted-foreground">Contributor</p>
        </div>
      </div>
      <span className="hidden h-8 w-px bg-border sm:block" aria-hidden="true" />
      <p className="text-xs text-muted-foreground">
        Shared <LocalTime value={plan.publishedAt} />
      </p>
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

  return (
    <article className="pb-16">
      <Link
        href="/discover"
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-control text-sm font-medium text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Explore itineraries
      </Link>
      <header className="overflow-hidden rounded-card border border-border bg-surface shadow-xs">
        {/* M9-F5: banner only when the plan has a catalog cover; without one the header stays as
            before. A missing photo file falls back to the marble inside the same frame. */}
        {getCover(plan.coverKey) ? (
          <TripCover
            coverKey={plan.coverKey}
            destination={plan.destination}
            size={1600}
            describe
            loading="eager"
            sizes="(min-width: 1280px) 80rem, 100vw"
            className="aspect-video w-full border-b border-border sm:aspect-[5/2]"
          />
        ) : null}
        <div className="px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
          <div className="max-w-4xl">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
              Community itinerary · {plan.destination}
            </p>
            <h1 className="mt-3 break-words font-display text-4xl font-semibold leading-[1.2] tracking-[-0.02em] sm:text-5xl">
              {plan.title}
            </h1>
            <div className="mt-6 flex flex-wrap gap-2">
              <Badge variant="primary">
                <MapPin aria-hidden="true" className="size-3.5" />
                {plan.destination}
              </Badge>
              <Badge variant="outline">
                <CalendarDays aria-hidden="true" className="size-3.5" />
                {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
              </Badge>
            </div>
            {plan.description ? (
              <p className="mt-5 max-w-3xl text-base leading-7 text-muted-foreground">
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
            <div className="mt-8 border-t border-border pt-5">
              <PublishedBy plan={plan} />
            </div>
          </div>
        </div>
      </header>

      {plan.snapshot.notes ? (
        <section aria-labelledby="trip-notes-heading" className="mt-10 max-w-4xl">
          <h2
            id="trip-notes-heading"
            className="font-display text-2xl font-semibold leading-[1.2] tracking-[-0.02em] sm:text-3xl"
          >
            Trip notes
          </h2>
          <TripNotes notes={plan.snapshot.notes} />
        </section>
      ) : null}

      <div className="mt-10 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-labelledby="itinerary-heading">
          <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
                Day by day
              </p>
              <h2
                id="itinerary-heading"
                className="mt-1 font-display text-2xl font-semibold leading-[1.2] tracking-[-0.02em] sm:text-3xl"
              >
                Itinerary
              </h2>
            </div>
            <Badge variant="primary">
              <Route aria-hidden="true" className="size-3.5" />
              {plan.snapshot.days.length} {plan.snapshot.days.length === 1 ? "day" : "days"}
            </Badge>
          </div>

          <ol className="mt-6 space-y-5">
            {plan.snapshot.days.map((day) => (
              <li key={day.dayIndex}>
                <Card padding="lg" className="shadow-none">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-yellow text-sm font-extrabold text-[#202940]">
                      {day.dayIndex}
                    </span>
                    <h3 className="text-lg font-semibold">Day {day.dayIndex}</h3>
                  </div>

                  {day.notes ? (
                    <p className="mt-4 flex items-start gap-2 rounded-control bg-surface-muted p-3 text-sm leading-6 text-muted-foreground">
                      <NotebookText
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0 text-primary"
                      />
                      <span>{day.notes}</span>
                    </p>
                  ) : null}

                  {day.items.length > 0 ? (
                    <ol className="mt-5 space-y-3">
                      {[...day.items]
                        .sort((first, second) => first.order - second.order)
                        .map((item, index) => {
                          const place = placeByKey.get(item.placeKey);
                          return (
                            <li
                              key={`${day.dayIndex}:${item.order}:${item.placeKey}`}
                              className="flex gap-3 rounded-card border border-border bg-surface-muted p-4"
                            >
                              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-primary shadow-xs">
                                {index + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="font-semibold">
                                    {place?.name ?? "Place details unavailable"}
                                  </p>
                                  {item.startTime ? (
                                    <time
                                      dateTime={item.startTime}
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary"
                                    >
                                      <Clock3 aria-hidden="true" className="size-3.5" />
                                      {item.startTime}
                                    </time>
                                  ) : null}
                                </div>
                                {place?.address ? (
                                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                    {place.address}
                                  </p>
                                ) : null}
                                {place?.category ? (
                                  <Badge variant="outline" className="mt-2">
                                    {place.category}
                                  </Badge>
                                ) : null}
                                {item.notes ? (
                                  <p className="mt-2 whitespace-pre-line text-[0.9375rem] leading-7 text-foreground">
                                    {item.notes}
                                  </p>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                    </ol>
                  ) : (
                    <p className="mt-5 rounded-control border border-dashed border-border p-4 text-sm text-muted-foreground">
                      No places shared
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-5 xl:sticky xl:top-24" aria-label="Itinerary map">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Places</p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight">Map</h2>
          </div>
          <PublicPlanMap places={plan.snapshot.places} />
        </aside>
      </div>
    </article>
  );
}
