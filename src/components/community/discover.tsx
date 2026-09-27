import * as React from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Compass, MapPin, Search, Sparkles } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PublicPlanListItemMock } from "@/mocks/public-plans";

export type PublicPlanVisualTone = "primary" | "yellow" | "coral" | "soft";

const visualToneClasses: Record<PublicPlanVisualTone, string> = {
  primary: "bg-primary text-primary-foreground",
  yellow: "bg-yellow text-foreground",
  coral: "bg-coral text-foreground",
  soft: "bg-primary-soft text-primary-hover",
};

const selectClasses =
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

  if (days === 0) return "Published today";
  if (days === 1) return "Published yesterday";
  if (days < 30) return `Published ${days} days ago`;

  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(publishedAt));
  return `Published ${formatted}`;
}

export interface DiscoverHeroProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  destination: string;
  durationDays: string;
  destinations: string[];
  durations: number[];
}

export function DiscoverHero({
  query,
  destination,
  durationDays,
  destinations,
  durations,
  className,
  ...props
}: DiscoverHeroProps) {
  return (
    <section className={cn("py-14 text-center sm:py-20 xl:py-24", className)} {...props}>
      <Badge
        variant="outline"
        className="border-primary/15 bg-surface px-4 py-2 text-primary shadow-xs"
      >
        <Sparkles aria-hidden="true" className="size-3.5" />
        Published by travelers worldwide
      </Badge>
      <h1 className="mx-auto mt-7 max-w-4xl text-4xl font-extrabold tracking-[-0.04em] sm:text-5xl xl:text-6xl">
        Where will you{" "}
        <span className="italic text-primary underline decoration-yellow decoration-4 underline-offset-8">
          go next?
        </span>
      </h1>
      <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
        Explore community-published itineraries, preview their day-by-day ideas and start a journey
        of your own.
      </p>

      <Card variant="elevated" className="mx-auto mt-10 max-w-5xl rounded-nav p-3 sm:p-4">
        <form
          action="/discover"
          className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.25fr)_minmax(0,1fr)_auto]"
          role="search"
        >
          <label className="relative block text-left">
            <span className="sr-only">Search public plans</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-primary"
              aria-hidden="true"
            />
            <Input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Where do you want to go?"
              className="h-12 border-transparent bg-surface-muted pl-11 shadow-none"
            />
          </label>

          <label className="relative block text-left">
            <span className="sr-only">Destination</span>
            <MapPin
              className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <select
              name="destination"
              defaultValue={destination}
              className={cn(selectClasses, "pl-9")}
            >
              <option value="">Any destination</option>
              {destinations.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="relative block text-left">
            <span className="sr-only">Duration</span>
            <CalendarDays
              className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <select
              name="durationDays"
              defaultValue={durationDays}
              className={cn(selectClasses, "pl-9")}
            >
              <option value="">Any duration</option>
              {durations.map((item) => (
                <option key={item} value={item}>
                  {item} days
                </option>
              ))}
            </select>
          </label>

          <Button type="submit" size="lg" className="w-full rounded-full px-6 lg:w-auto">
            <Search aria-hidden="true" />
            Explore Plans
          </Button>
        </form>
      </Card>
    </section>
  );
}

export interface DiscoverFilterOption {
  value: string;
  label: string;
  count: number;
  href: string;
}

export interface PublicPlanFiltersProps extends React.HTMLAttributes<HTMLElement> {
  destinationOptions: DiscoverFilterOption[];
  durationOptions: DiscoverFilterOption[];
  activeDestination: string;
  activeDuration: string;
}

export function PublicPlanFilters({
  destinationOptions,
  durationOptions,
  activeDestination,
  activeDuration,
  className,
  ...props
}: PublicPlanFiltersProps) {
  return (
    <section className={cn("space-y-3", className)} aria-label="Public plan filters" {...props}>
      <nav aria-label="Filter by destination" className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-center gap-2">
          {destinationOptions.map((option) => {
            const selected = option.value === activeDestination;
            return (
              <Button
                key={option.value || "all"}
                asChild
                size="sm"
                variant={selected ? "primary" : "secondary"}
              >
                <Link href={option.href} aria-current={selected ? "true" : undefined}>
                  {option.label}
                  <span
                    className={cn(
                      "text-[10px]",
                      selected ? "text-primary-foreground/70" : "text-muted-foreground",
                    )}
                  >
                    {option.count}
                  </span>
                </Link>
              </Button>
            );
          })}
        </div>
      </nav>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Filter by duration" className="overflow-x-auto pb-1">
          <div className="flex min-w-max items-center gap-2">
            {durationOptions.map((option) => {
              const selected = option.value === activeDuration;
              return (
                <Button
                  key={option.value || "any"}
                  asChild
                  size="sm"
                  variant={selected ? "primary" : "ghost"}
                >
                  <Link href={option.href} aria-current={selected ? "true" : undefined}>
                    {option.label}
                  </Link>
                </Button>
              );
            })}
          </div>
        </nav>
        <Badge variant="outline" className="shrink-0">
          Sorted by latest
        </Badge>
      </div>
    </section>
  );
}

export interface PublicPlanCardProps extends React.HTMLAttributes<HTMLElement> {
  plan: PublicPlanListItemMock;
  referenceDate: string;
  tone?: PublicPlanVisualTone;
}

export function PublicPlanCard({
  plan,
  referenceDate,
  tone = "primary",
  className,
  ...props
}: PublicPlanCardProps) {
  return (
    <article className={cn("h-full", className)} {...props}>
      <Card
        variant="interactive"
        padding="none"
        className="group flex h-full flex-col overflow-hidden"
      >
        <div
          className={cn(
            "relative flex min-h-44 flex-col overflow-hidden p-5",
            visualToneClasses[tone],
          )}
        >
          <span
            className="absolute -right-10 -top-14 size-44 rounded-full border border-current opacity-15"
            aria-hidden="true"
          />
          <span
            className="absolute -bottom-24 -left-8 size-52 rounded-full border border-current opacity-10"
            aria-hidden="true"
          />
          <span
            className="absolute bottom-12 right-8 size-16 rotate-12 rounded-card border border-current opacity-10"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <Badge className="border-current/15 bg-surface/90 text-foreground">
              {plan.durationDays} days
            </Badge>
            <Compass className="size-5 opacity-70" aria-hidden="true" />
          </div>
          <div className="relative z-10 mt-auto">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] opacity-80">
              <MapPin className="size-3.5" aria-hidden="true" />
              {plan.destination}
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <h2 className="text-lg font-bold tracking-tight">{plan.title}</h2>
          <div className="mt-3 flex items-center gap-2">
            <Avatar name={plan.author.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">by {plan.author.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {formatPublishedContext(plan.publishedAt, referenceDate)}
              </p>
            </div>
          </div>
          <p className="mt-4 line-clamp-3 text-sm leading-6 text-muted-foreground">
            {plan.description}
          </p>
          <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-5">
            <span className="text-xs font-medium text-muted-foreground">Community plan</span>
            <Button asChild variant="link" size="sm">
              <Link href={`/plans/${plan.id}`}>
                View Plan
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </Card>
    </article>
  );
}

export interface LatestPlansSectionProps extends React.HTMLAttributes<HTMLElement> {
  plans: PublicPlanListItemMock[];
  referenceDate: string;
}

export function LatestPlansSection({
  plans,
  referenceDate,
  className,
  ...props
}: LatestPlansSectionProps) {
  const tones: PublicPlanVisualTone[] = ["primary", "yellow", "soft", "coral"];

  return (
    <section
      id="latest-plans"
      className={className}
      aria-labelledby="latest-plans-heading"
      {...props}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            Community collection
          </p>
          <h2
            id="latest-plans-heading"
            className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl"
          >
            Latest public plans
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Recently published and republished itineraries, newest first.
          </p>
        </div>
        <Badge variant="primary">{plans.length} plans</Badge>
      </div>

      {plans.length > 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan, index) => (
            <PublicPlanCard
              key={plan.id}
              plan={plan}
              referenceDate={referenceDate}
              tone={tones[index % tones.length]}
            />
          ))}
        </div>
      ) : (
        <Card
          variant="dashed"
          className="mt-6 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <Compass className="size-9 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-xl font-bold">No public plans found</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Try a broader search, another destination or a different trip duration.
          </p>
          <Button asChild variant="secondary" className="mt-5">
            <Link href="/discover">Clear filters</Link>
          </Button>
        </Card>
      )}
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
      className={cn(
        "relative overflow-hidden rounded-card-lg border border-border bg-surface p-7 shadow-card sm:p-10",
        className,
      )}
      {...props}
    >
      <span
        className="absolute -right-16 top-1/2 size-64 -translate-y-1/2 rounded-full bg-yellow-soft opacity-75 blur-2xl"
        aria-hidden="true"
      />
      <div className="relative z-10 max-w-3xl">
        <Badge variant="primary">
          <Sparkles aria-hidden="true" className="size-3.5" />
          TripShare creators
        </Badge>
        <h2 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Have a travel plan you&apos;re <span className="italic text-primary">proud of?</span>
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
          Publication starts from a Trip you own, so private expenses, members and comments always
          stay out of the public snapshot.
        </p>
        <Button asChild className="mt-6">
          <Link href={tripsHref}>
            Choose an owned trip
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
