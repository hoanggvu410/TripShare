import { CalendarDays, Clock3, Compass, MapPin, NotebookText, Route } from "lucide-react";

import { PublicPlanMap } from "@/components/community/public-plan-map";
import { ClonePlanDialog } from "@/components/community/clone-plan-dialog";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { PublicPlanDetailDto, PublicPlanSnapshotPlaceV1 } from "@/domain/public-plan/dto";

export interface PublicPlanDetailProps {
  plan: PublicPlanDetailDto;
  isAuthenticated: boolean;
}

function PublishedBy({ plan }: Pick<PublicPlanDetailProps, "plan">) {
  const publishedAt = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(plan.publishedAt));

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2.5">
        <Avatar name={plan.author.name} size="default" />
        <div>
          <p className="text-sm font-semibold">{plan.author.name}</p>
          <p className="text-xs text-muted-foreground">Community author</p>
        </div>
      </div>
      <span className="hidden h-8 w-px bg-border sm:block" aria-hidden="true" />
      <p className="text-xs text-muted-foreground">
        Published <time dateTime={plan.publishedAt}>{publishedAt}</time>
      </p>
    </div>
  );
}

function PlaceCard({ place, number }: { place: PublicPlanSnapshotPlaceV1; number: number }) {
  return (
    <article className="h-full" data-place-key={place.key}>
      <Card className="h-full">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
            {number}
          </span>
          <div className="min-w-0">
            <h3 className="font-bold tracking-tight">{place.name}</h3>
            {place.category ? (
              <Badge variant="outline" className="mt-2">
                {place.category}
              </Badge>
            ) : null}
            {place.address ? (
              <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-muted-foreground">
                <MapPin aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
                <span>{place.address}</span>
              </p>
            ) : null}
          </div>
        </div>
      </Card>
    </article>
  );
}

export function PublicPlanDetail({ plan, isAuthenticated }: PublicPlanDetailProps) {
  const placeByKey = new Map(plan.snapshot.places.map((place) => [place.key, place]));

  return (
    <article className="pb-16">
      <header className="relative overflow-hidden rounded-card-lg border border-border bg-primary px-6 py-10 text-primary-foreground shadow-elevated sm:px-10 sm:py-14 lg:px-14">
        <span
          className="absolute -right-16 -top-24 size-72 rounded-full border border-current opacity-10"
          aria-hidden="true"
        />
        <span
          className="absolute -bottom-24 left-1/3 size-64 rounded-full bg-yellow opacity-10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative max-w-4xl">
          <Badge className="border-primary-foreground/20 bg-surface/95 text-foreground">
            <Compass aria-hidden="true" className="size-3.5" />
            Community plan
          </Badge>
          <h1 className="mt-6 text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl lg:text-6xl">
            {plan.title}
          </h1>
          <div className="mt-6 flex flex-wrap gap-2">
            <Badge className="border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground">
              <MapPin aria-hidden="true" className="size-3.5" />
              {plan.destination}
            </Badge>
            <Badge className="border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
            </Badge>
          </div>
          {plan.description ? (
            <p className="mt-6 max-w-3xl text-base leading-7 text-primary-foreground/85 sm:text-lg">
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
            <p className="text-sm text-primary-foreground/75">
              Create an independent private Trip from this published plan.
            </p>
          </div>
          <div className="mt-8 border-t border-primary-foreground/20 pt-6">
            <PublishedBy plan={plan} />
          </div>
        </div>
      </header>

      <div className="mt-10 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-labelledby="itinerary-heading">
          <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
                Relative itinerary
              </p>
              <h2
                id="itinerary-heading"
                className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl"
              >
                Day-by-day plan
              </h2>
            </div>
            <Badge variant="primary">
              <Route aria-hidden="true" className="size-3.5" />
              {plan.snapshot.days.length} days
            </Badge>
          </div>

          <ol className="mt-6 space-y-5">
            {plan.snapshot.days.map((day) => (
              <li key={day.dayIndex}>
                <Card padding="lg">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-yellow text-sm font-extrabold text-foreground">
                      {day.dayIndex}
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Itinerary
                      </p>
                      <h3 className="text-lg font-bold">Day {day.dayIndex}</h3>
                    </div>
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
                                {item.notes ? (
                                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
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
                      No stops were published for this day.
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-5 xl:sticky xl:top-24" aria-label="Plan map">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Places at a glance
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">Map</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              A read-only view of the places saved in this published snapshot.
            </p>
          </div>
          <PublicPlanMap places={plan.snapshot.places} />
        </aside>
      </div>

      <section className="mt-12" aria-labelledby="places-heading">
        <div className="border-b border-border pb-4">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Published places
          </p>
          <h2 id="places-heading" className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Places in this plan
          </h2>
        </div>
        {plan.snapshot.places.length > 0 ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plan.snapshot.places.map((place, index) => (
              <PlaceCard key={place.key} place={place} number={index + 1} />
            ))}
          </div>
        ) : (
          <Card variant="dashed" className="mt-6 text-center text-sm text-muted-foreground">
            This public plan does not include any places yet.
          </Card>
        )}
      </section>
    </article>
  );
}
