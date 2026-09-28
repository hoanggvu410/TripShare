import * as React from "react";
import Link from "next/link";
import { ArrowDownUp, ArrowRight, CalendarDays, Compass, MapPin, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
export type TripVisualTone = "primary" | "coral" | "yellow" | "deep";

export interface TripListItem {
  id: string;
  name: string;
  description: string | null;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "VIEW" | "EDIT";
  role: "OWNER" | "MEMBER";
}

export type TripRoleFilter = "all" | "owner" | "member";
export type TripSort = "nearest" | "farthest" | "name";

const visualToneClasses: Record<TripVisualTone, string> = {
  primary: "bg-primary text-primary-foreground",
  coral: "bg-coral text-foreground",
  yellow: "bg-yellow text-foreground",
  deep: "bg-primary-hover text-primary-foreground",
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

function formatDateRange(startDate: string, endDate: string) {
  const start = formatDate(startDate);
  const end = formatDate(endDate);
  const [endMonthDay] = end.split(",");
  const endYear = new Date(endDate).getUTCFullYear();
  const startYear = new Date(startDate).getUTCFullYear();

  return startYear === endYear
    ? `${start.replace(`, ${startYear}`, "")} – ${endMonthDay}, ${endYear}`
    : `${start} – ${end}`;
}

function getDurationDays(startDate: string, endDate: string) {
  const millisecondsPerDay = 86_400_000;
  return (
    Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / millisecondsPerDay) +
    1
  );
}

function getTripTiming(trip: TripListItem, referenceDate: string) {
  const reference = new Date(referenceDate).getTime();
  const start = new Date(trip.startDate).getTime();
  const end = new Date(trip.endDate).getTime();

  if (reference >= start && reference <= end) return "Ongoing";
  if (reference < start) return "Upcoming";
  return "Completed";
}

export interface TripCardProps extends React.HTMLAttributes<HTMLElement> {
  trip: TripListItem;
  referenceDate: string;
  visualTone?: TripVisualTone;
}

export function TripCard({
  trip,
  referenceDate,
  visualTone = "primary",
  className,
  ...props
}: TripCardProps) {
  const timing = getTripTiming(trip, referenceDate);
  const duration = getDurationDays(trip.startDate, trip.endDate);
  const isOwner = trip.role === "OWNER";

  return (
    <article className={cn("h-full", className)} {...props}>
      <Card
        variant="interactive"
        padding="none"
        className="group flex h-full flex-col overflow-hidden"
      >
        <div
          className={cn(
            "relative flex min-h-48 flex-col overflow-hidden p-5",
            visualToneClasses[visualTone],
          )}
        >
          <span
            className="absolute -right-14 -top-20 size-52 rounded-full border border-current opacity-15"
            aria-hidden="true"
          />
          <span
            className="absolute -bottom-24 right-12 size-56 rounded-full border border-current opacity-10"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <Badge className="border-current/20 bg-surface/90 text-foreground">{timing}</Badge>
            <Badge variant={isOwner ? "yellow" : "neutral"}>{isOwner ? "Owner" : "Member"}</Badge>
          </div>
          <div className="relative z-10 mt-auto">
            <h2 className="text-xl font-bold tracking-tight">{trip.name}</h2>
            <p className="mt-2 flex items-center gap-1.5 text-sm opacity-80">
              <MapPin className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{trip.destination}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2 font-medium">
              <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{formatDateRange(trip.startDate, trip.endDate)}</span>
            </span>
            <Badge variant="outline">{duration} days</Badge>
          </div>

          <p className="mt-4 line-clamp-2 text-sm leading-6 text-muted-foreground">
            {trip.description ?? "A private workspace for this journey."}
          </p>

          <div className="mt-auto flex items-center justify-between gap-3 pt-5">
            <span className="text-xs font-medium text-muted-foreground">
              {trip.planMode === "VIEW" ? "Plan is view only" : `Planning in ${trip.currency}`}
            </span>
            <Button asChild variant={isOwner ? "primary" : "secondary"} size="sm">
              <Link href={`/trips/${trip.id}`}>
                {isOwner ? "Open workspace" : "View trip"}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </Card>
    </article>
  );
}

export interface TripFilterOption {
  value: TripRoleFilter;
  label: string;
  count: number;
  href: string;
}

export interface TripsToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  filters: TripFilterOption[];
  activeFilter: TripRoleFilter;
  query: string;
  sort: TripSort;
}

export function TripsToolbar({
  filters,
  activeFilter,
  query,
  sort,
  className,
  ...props
}: TripsToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between",
        className,
      )}
      {...props}
    >
      <nav aria-label="Filter trips" className="overflow-x-auto pb-1">
        <div className="flex min-w-max gap-2">
          {filters.map((filter) => {
            const selected = filter.value === activeFilter;
            return (
              <Button
                key={filter.value}
                asChild
                variant={selected ? "primary" : "secondary"}
                size="sm"
              >
                <Link href={filter.href} aria-current={selected ? "page" : undefined}>
                  {filter.label} ({filter.count})
                </Link>
              </Button>
            );
          })}
        </div>
      </nav>

      <form action="/trips" className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {activeFilter !== "all" ? <input type="hidden" name="filter" value={activeFilter} /> : null}
        <label className="relative block min-w-0 sm:w-64">
          <span className="sr-only">Search your trips</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Search your trips…"
            className="pl-9"
          />
        </label>
        <label className="sr-only" htmlFor="trip-sort">
          Sort trips
        </label>
        <select
          id="trip-sort"
          name="sort"
          defaultValue={sort}
          className="h-10 rounded-control border border-border bg-surface px-3 text-sm font-medium text-foreground shadow-xs outline-none transition-colors hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25"
        >
          <option value="nearest">Nearest date</option>
          <option value="farthest">Farthest date</option>
          <option value="name">Trip name</option>
        </select>
        <Button
          type="submit"
          variant="secondary"
          size="icon"
          aria-label="Apply trip search and sorting"
        >
          <ArrowDownUp aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}

export interface CreateTripPromptCardProps extends React.HTMLAttributes<HTMLElement> {
  createHref?: string;
  discoverHref?: string;
}

export function CreateTripPromptCard({
  createHref,
  discoverHref,
  className,
  ...props
}: CreateTripPromptCardProps) {
  return (
    <article className={cn("h-full", className)} {...props}>
      <Card
        variant="dashed"
        className="flex min-h-[24rem] h-full flex-col items-center justify-center p-7 text-center"
      >
        <span className="flex size-14 items-center justify-center rounded-card border border-primary/15 bg-primary-soft text-primary shadow-xs">
          <Plus className="size-7" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-xl font-bold tracking-tight">Plan a new journey</h2>
        <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
          Create a private trip, choose your dates and invite people when you are ready.
        </p>
        {createHref || discoverHref ? (
          <div className="mt-6 flex w-full max-w-sm flex-col gap-3">
            {createHref ? (
              <Button asChild>
                <Link href={createHref}>
                  <Plus aria-hidden="true" />
                  Start from scratch
                </Link>
              </Button>
            ) : null}
            {discoverHref ? (
              <Button asChild variant="secondary">
                <Link href={discoverHref}>
                  <Compass aria-hidden="true" />
                  Browse community plans
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>
    </article>
  );
}
