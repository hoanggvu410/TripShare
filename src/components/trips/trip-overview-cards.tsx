import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  Landmark,
  MapPinned,
  Plane,
  TrainFront,
  Utensils,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type {
  ItineraryDayMock,
  ItineraryIconName,
  TripMemberMock,
  TripOverviewMock,
  TripRouteStopMock,
} from "@/mocks/trip-overview";

const memberColorClasses: Record<TripMemberMock["color"], string> = {
  primary: "bg-primary text-primary-foreground",
  yellow: "bg-yellow-soft text-foreground",
  coral: "bg-coral-soft text-foreground",
  neutral: "bg-surface-muted text-muted-foreground",
};

export interface TripHeroCardProps extends React.HTMLAttributes<HTMLDivElement> {
  trip: Pick<TripOverviewMock, "id" | "name" | "compactDateRange" | "description" | "members">;
}

export function TripHeroCard({ trip, className, ...props }: TripHeroCardProps) {
  return (
    <Card
      variant="hero"
      className={cn(
        "relative flex min-h-56 flex-col overflow-hidden p-6",
        "after:absolute after:-right-12 after:-bottom-20 after:size-64 after:rounded-full after:border after:border-white/15",
        "before:absolute before:right-10 before:top-11 before:size-36 before:rounded-full before:border before:border-dashed before:border-white/20",
        className,
      )}
      {...props}
    >
      <div className="relative z-10 flex items-start justify-between gap-3">
        <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium">
          Hey Hoang! <span aria-hidden="true">👋</span>
        </span>
        <Badge className="border-primary-foreground/10 bg-primary-hover/70 text-primary-foreground">
          Japan
        </Badge>
      </div>

      <div className="relative z-10 mt-5 min-w-0">
        <h2 className="text-2xl font-bold tracking-tight">{trip.name}</h2>
        <p className="mt-2 text-sm text-primary-foreground/75">{trip.compactDateRange} · 7 days</p>
        <p className="mt-1 truncate text-sm italic text-primary-foreground/60">
          {trip.description}
        </p>
      </div>

      <div className="relative z-10 mt-auto flex items-end justify-between gap-4 border-t border-white/15 pt-4">
        <AvatarStack
          people={trip.members.map((member) => ({ name: member.name }))}
          max={3}
          size="sm"
          className="[&>span]:border-primary"
        />
        <Button
          asChild
          size="sm"
          className="border border-primary-foreground/15 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/20"
        >
          <Link href={`/trips/${trip.id}/plan`}>
            View plan
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </Card>
  );
}

export interface ExpenseSummaryCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tripId: string;
  expenses: TripOverviewMock["expenses"];
}

export function ExpenseSummaryCard({
  tripId,
  expenses,
  className,
  ...props
}: ExpenseSummaryCardProps) {
  return (
    <Card className={cn("flex min-h-56 flex-col", className)} {...props}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-bold">
          <span className="flex size-9 items-center justify-center rounded-control bg-primary-soft text-primary">
            <CircleDollarSign className="size-5" aria-hidden="true" />
          </span>
          Expenses
        </span>
        <span className="text-xs text-muted-foreground">This trip</span>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-3xl font-bold tracking-tight tabular-nums">{expenses.total}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {expenses.transactionCount} transactions · {expenses.currency}
          </p>
        </div>
      </div>
      <div
        className="mt-auto flex h-12 items-end gap-2 border-t border-border pt-3"
        aria-hidden="true"
      >
        {expenses.categories.map((category) => (
          <span
            key={category.label}
            className="min-w-0 flex-1 rounded-t-sm bg-primary-soft transition-colors hover:bg-primary"
            style={{ height: `${Math.max(category.percentage, 14)}%` }}
            title={`${category.label}: ${category.percentage}%`}
          />
        ))}
      </div>
      <Button asChild variant="link" size="sm" className="mt-3 self-start">
        <Link href={`/trips/${tripId}/expenses`}>
          View expenses <ChevronRight aria-hidden="true" />
        </Link>
      </Button>
    </Card>
  );
}

export interface TravelCompanionsCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tripId: string;
  members: TripMemberMock[];
}

export function TravelCompanionsCard({
  tripId,
  members,
  className,
  ...props
}: TravelCompanionsCardProps) {
  return (
    <Card className={cn("min-h-56", className)} {...props}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-control bg-primary-soft text-primary">
            <Users className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-bold">Travel companions</h2>
            <p className="text-xs text-muted-foreground">
              {members.length} people planning together
            </p>
          </div>
        </div>
        <Button asChild variant="link" size="sm">
          <Link href={`/trips/${tripId}/members`}>Manage</Link>
        </Button>
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {members.slice(0, 4).map((member) => (
          <li key={member.id} className="flex min-w-0 items-center gap-2 rounded-control py-1">
            <Avatar name={member.name} size="sm" className={memberColorClasses[member.color]} />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{member.name}</span>
            <span className="text-xs text-muted-foreground">{member.role}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export interface TripRouteSummaryProps extends React.HTMLAttributes<HTMLDivElement> {
  route: TripOverviewMock["route"];
}

function RouteMarker({ stop }: { stop: TripRouteStopMock }) {
  return (
    <span
      className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${stop.x}%`, top: `${stop.y}%` }}
    >
      <span className="block rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-bold shadow-xs">
        {stop.city}
      </span>
      <span className="mx-auto mt-1 block size-3 rounded-full border-[3px] border-primary bg-surface shadow-xs" />
    </span>
  );
}

export function TripRouteSummary({ route, className, ...props }: TripRouteSummaryProps) {
  const routePoints = route.stops.map((stop) => `${stop.x},${stop.y}`).join(" ");

  return (
    <Card className={cn("min-h-[31rem]", className)} {...props}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-control bg-primary-soft text-primary">
            <MapPinned className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-bold">Trip route</h2>
            <p className="text-xs text-muted-foreground">
              {route.stops.length} stops · {route.transport}
            </p>
          </div>
        </div>
        <Badge variant="outline">Static preview</Badge>
      </div>

      <div
        role="img"
        aria-label={`Route from ${route.stops.map((stop) => stop.city).join(" to ")}`}
        className="relative mt-5 min-h-[22rem] overflow-hidden rounded-card bg-primary-soft sm:min-h-[30rem] xl:min-h-[34rem]"
      >
        <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:32px_32px]" />
        <div className="absolute -right-20 top-8 h-72 w-[28rem] rotate-[-34deg] rounded-[50%] border border-primary/15 bg-yellow-soft/55" />
        <span className="absolute left-8 top-16 text-xs font-semibold uppercase tracking-[0.22em] text-primary/30">
          Sea of Japan
        </span>
        <svg
          className="absolute inset-0 size-full text-primary"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={routePoints}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeDasharray="3 2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {route.stops.map((stop) => (
          <RouteMarker key={stop.id} stop={stop} />
        ))}

        <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-card border border-border bg-surface p-3 shadow-card">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
            <TrainFront className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">
              {route.stops.map((stop) => stop.city).join(" → ")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {route.distance} · {route.transport}
            </p>
          </div>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </div>
      </div>
    </Card>
  );
}

const itineraryIcons: Record<ItineraryIconName, LucideIcon> = {
  plane: Plane,
  hotel: BedDouble,
  food: Utensils,
  landmark: Landmark,
};

const itineraryToneClasses: Record<ItineraryIconName, string> = {
  plane: "bg-primary-soft text-primary",
  hotel: "bg-yellow-soft text-foreground",
  food: "bg-coral-soft text-foreground",
  landmark: "bg-coral-soft text-foreground",
};

export interface UpcomingItinerarySummaryProps extends React.HTMLAttributes<HTMLDivElement> {
  tripId: string;
  days: ItineraryDayMock[];
}

export function UpcomingItinerarySummary({
  tripId,
  days,
  className,
  ...props
}: UpcomingItinerarySummaryProps) {
  return (
    <Card className={cn("min-h-[43rem]", className)} {...props}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-control bg-primary-soft text-primary">
            <CalendarDays className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold">Upcoming itinerary</h2>
            <p className="text-sm text-muted-foreground">First 48 hours in Tokyo & Asakusa</p>
          </div>
        </div>
        <Button asChild variant="link" size="sm">
          <Link href={`/trips/${tripId}/plan`}>
            View full schedule <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      </div>

      <div className="mt-5 space-y-7">
        {days.map((day) => (
          <section key={day.id} aria-labelledby={`${day.id}-heading`}>
            <div className="flex items-center gap-3">
              <Badge className="border-foreground bg-foreground px-3 py-1.5 text-background">
                {day.label}
              </Badge>
              <h3 id={`${day.id}-heading`} className="text-sm font-bold">
                {day.date}
              </h3>
              <span className="h-px min-w-4 flex-1 bg-border" aria-hidden="true" />
              <span className="hidden text-xs text-muted-foreground sm:inline">{day.area}</span>
            </div>

            <ol className="ml-2 mt-4 space-y-4 border-l-2 border-primary-soft pl-7">
              {day.events.map((event) => {
                const Icon = itineraryIcons[event.icon];
                return (
                  <li
                    key={event.id}
                    className="relative grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-control p-2 transition-colors hover:bg-surface-muted/70"
                  >
                    <span
                      className="absolute -left-[2.2rem] top-5 size-2.5 rounded-full border-2 border-surface bg-primary"
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        "flex size-10 items-center justify-center rounded-control",
                        itineraryToneClasses[event.icon],
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold">{event.title}</h4>
                        {event.category ? (
                          <Badge variant={event.categoryTone}>{event.category}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                        {event.description}
                      </p>
                    </div>
                    <time className="rounded-control bg-surface-muted px-2.5 py-1 text-xs font-semibold tabular-nums">
                      {event.time}
                    </time>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </Card>
  );
}
