import * as React from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Compass, MapPin, Search, X } from "lucide-react";

import { formatInstant } from "@/shared/format/date";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { TripCover } from "@/shared/ui/trip-cover";
import type { PublicPlanListItemDto } from "@/modules/community/domain/dto";
import { cn } from "@/shared/utils";

const filterInputClasses =
  "h-12 w-full rounded-control border border-border bg-surface px-3 text-sm font-medium text-foreground shadow-xs outline-none transition-[border-color,box-shadow] hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25";

function formatPublishedContext(publishedAt: string, referenceDate: string) {
  const millisecondsPerDay = 86_400_000;
  const published = new Date(publishedAt);
  const reference = new Date(referenceDate);
  const publishedDay = Date.UTC(
    published.getUTCFullYear(),
    published.getUTCMonth(),
    published.getUTCDate(),
  );
  const referenceDay = Date.UTC(
    reference.getUTCFullYear(),
    reference.getUTCMonth(),
    reference.getUTCDate(),
  );
  const days = Math.max(0, Math.floor((referenceDay - publishedDay) / millisecondsPerDay));

  if (days === 0) return "Shared today";
  if (days === 1) return "Shared yesterday";
  if (days < 30) return `Shared ${days} days ago`;

  // Same UTC calendar basis as the relative labels above.
  return `Shared ${formatInstant(publishedAt, "date", "UTC")}`;
}

export interface DiscoverHeroProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  destination: string;
  durationDays: string;
}

export function DiscoverHero({
  query,
  destination,
  durationDays,
  className,
  ...props
}: DiscoverHeroProps) {
  return (
    <section className={cn("pb-10 pt-10 sm:pb-12 sm:pt-14", className)} {...props}>
      <h1 className="mx-auto max-w-4xl text-center font-display text-[clamp(2.75rem,5vw,4.5rem)] font-semibold leading-[1.12] tracking-[-0.035em]">
        Where to next?
      </h1>

      <Card variant="default" className="mt-7 rounded-card p-3 sm:p-4">
        <form
          action="/discover"
          className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_auto]"
          role="search"
        >
          <label className="relative block">
            <span className="sr-only">Search itineraries</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Trip name or place…"
              className="h-12 pl-11"
            />
          </label>

          <label className="relative block text-left">
            <span className="sr-only">Destination</span>
            <MapPin
              className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="text"
              name="destination"
              defaultValue={destination}
              placeholder="Any destination"
              className={cn(filterInputClasses, "pl-9")}
            />
          </label>

          <label className="relative block text-left">
            <span className="sr-only">Days</span>
            <CalendarDays
              className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="number"
              name="durationDays"
              defaultValue={durationDays}
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="Days"
              className={cn(filterInputClasses, "pl-9")}
            />
          </label>

          <Button type="submit" size="lg" className="w-full px-6 md:w-auto">
            <Search aria-hidden="true" />
            Search itineraries
          </Button>
        </form>
      </Card>
    </section>
  );
}

export interface DiscoverHrefInput {
  query?: string;
  destination?: string;
  durationDays?: string;
  cursor?: string;
}

export function buildDiscoverHref({
  query,
  destination,
  durationDays,
  cursor,
}: DiscoverHrefInput = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (destination) params.set("destination", destination);
  if (durationDays) params.set("durationDays", durationDays);
  if (cursor) params.set("cursor", cursor);
  const serialized = params.toString();
  return serialized ? `/discover?${serialized}` : "/discover";
}

export interface PublicPlanFiltersProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  destination: string;
  durationDays: string;
}

export function PublicPlanFilters({
  query,
  destination,
  durationDays,
  className,
  ...props
}: PublicPlanFiltersProps) {
  if (!query && !destination && !durationDays) return null;

  return (
    <section className={className} aria-label="Active filters" {...props}>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-center gap-2">
          {destination ? (
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ query, durationDays })}
                aria-label={`Remove destination filter ${destination}`}
              >
                {destination}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {durationDays ? (
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ query, destination })}
                aria-label={`Remove ${durationDays}-day filter`}
              >
                {durationDays} {durationDays === "1" ? "day" : "days"}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href="/discover">Clear filters</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export interface PublicPlanCardProps extends React.HTMLAttributes<HTMLElement> {
  plan: PublicPlanListItemDto;
  referenceDate: string;
  /** `eager` for cards in the first row, which are above the fold (plan 26 §3.4); else lazy. */
  coverLoading?: "lazy" | "eager";
}

/** Cards in the first rendered row (up to three columns) load their cover eagerly. */
export const EAGER_COVER_CARD_COUNT = 3;

export function PublicPlanCard({
  plan,
  referenceDate,
  coverLoading = "lazy",
  className,
  ...props
}: PublicPlanCardProps) {
  return (
    <article className={cn("h-full", className)} {...props}>
      <Card
        variant="interactive"
        padding="none"
        className="group relative flex h-full flex-col overflow-hidden"
      >
        {/* M9-F5: large 16:9 cover on top, travel-guide style; marble in the same frame when the
            plan has no cover or the photo is missing. Decorative: the title and destination
            follow as text. */}
        <TripCover
          coverKey={plan.coverKey}
          destination={plan.destination}
          size={800}
          loading={coverLoading}
          sizes="(min-width: 1280px) 25rem, (min-width: 640px) 50vw, 100vw"
          className="aspect-video w-full border-b border-border"
        />

        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-center gap-3">
            <p className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-primary">
              <MapPin className="size-4 shrink-0" aria-hidden="true" />
              <span className="break-words">{plan.destination}</span>
            </p>
            <span className="shrink-0 text-xs font-semibold text-muted-foreground">
              {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
            </span>
          </div>
          <h3 className="mt-2 text-lg font-semibold leading-snug tracking-[-0.01em]">
            <Link
              href={`/plans/${encodeURIComponent(plan.id)}`}
              className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {plan.title}
            </Link>
          </h3>
          {plan.description ? (
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
              {plan.description}
            </p>
          ) : null}
          <div className="mt-3 flex items-center gap-2">
            <Avatar name={plan.author.name} size="sm" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">Shared by {plan.author.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatPublishedContext(plan.publishedAt, referenceDate)}
              </p>
            </div>
          </div>
          <div
            className="mt-auto flex items-center justify-end gap-1 pt-5 text-sm font-semibold text-primary"
            aria-hidden="true"
          >
            View itinerary
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </div>
      </Card>
    </article>
  );
}

export interface LatestPlansSectionProps extends React.HTMLAttributes<HTMLElement> {
  plans: PublicPlanListItemDto[];
  referenceDate: string;
  nextHref?: string;
  /** True when a search, destination or duration filter is applied. */
  hasActiveFilters?: boolean;
}

export function LatestPlansSection({
  plans,
  referenceDate,
  nextHref,
  hasActiveFilters = false,
  className,
  ...props
}: LatestPlansSectionProps) {
  return (
    <section
      id="latest-plans"
      className={className}
      aria-labelledby="latest-plans-heading"
      {...props}
    >
      <h2
        id="latest-plans-heading"
        className="border-b border-border pb-4 font-display text-2xl font-semibold leading-[1.2] tracking-[-0.02em] sm:text-3xl"
      >
        Community itineraries
      </h2>

      {plans.length > 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan, index) => (
            <PublicPlanCard
              key={plan.id}
              plan={plan}
              referenceDate={referenceDate}
              coverLoading={index < EAGER_COVER_CARD_COUNT ? "eager" : "lazy"}
            />
          ))}
        </div>
      ) : hasActiveFilters ? (
        <Card
          variant="dashed"
          className="mt-6 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <Compass className="size-9 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-xl font-semibold">No matching itineraries</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Try a broader search, another destination, or a different trip length.
          </p>
          <Button asChild variant="secondary" className="mt-5">
            <Link href="/discover">Clear filters</Link>
          </Button>
        </Card>
      ) : (
        <Card
          variant="dashed"
          className="mt-6 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <Compass className="size-9 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-xl font-semibold">No shared itineraries yet</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            When travelers share a trip plan, it shows up here for everyone to explore.
          </p>
        </Card>
      )}
      {nextHref ? (
        <div className="mt-8 flex justify-center">
          <Button asChild variant="secondary" size="lg">
            <Link href={nextHref}>
              More itineraries
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export interface DiscoverCreatorCalloutProps extends React.HTMLAttributes<HTMLElement> {
  tripsHref?: string;
}

export function DiscoverCreatorCallout({
  tripsHref = "/trips",
  className,
  ...props
}: DiscoverCreatorCalloutProps) {
  return (
    <section
      className={cn("rounded-card border border-border bg-surface-muted p-6 sm:p-8", className)}
      {...props}
    >
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">Share</p>
        <h2 className="mt-2 font-display text-2xl font-semibold leading-[1.2] tracking-[-0.02em] sm:text-3xl">
          Have an itinerary worth sharing?
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Choose a trip you created to share an itinerary. Expenses, members, and private comments
          won&apos;t appear in the public version.
        </p>
        <Button asChild variant="secondary" className="mt-5">
          <Link href={tripsHref}>
            Go to your trips
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
