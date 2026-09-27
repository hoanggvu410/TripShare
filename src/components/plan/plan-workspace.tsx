import * as React from "react";
import Link from "next/link";
import { Landmark, MapPin, ShoppingBasket, Telescope, Utensils } from "lucide-react";

import { ItineraryItem } from "@/components/plan/itinerary-item";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { PlanDayMock, PlanPlaceIcon, PlanPlaceMock } from "@/mocks/trip-plan";

const placeIcons = {
  market: ShoppingBasket,
  landmark: Landmark,
  food: Utensils,
  viewpoint: Telescope,
} satisfies Record<PlanPlaceIcon, typeof MapPin>;

export interface PlanDayOption {
  dayIndex: number;
  label: string;
  shortDate: string;
  href: string;
}

export interface DaySelectorProps extends React.HTMLAttributes<HTMLElement> {
  days: PlanDayOption[];
  activeDay: number;
}

export function DaySelector({ days, activeDay, className, ...props }: DaySelectorProps) {
  return (
    <nav
      aria-label="Choose itinerary day"
      className={cn(
        "overflow-x-auto rounded-card border border-border bg-surface p-2 shadow-xs",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-max items-center gap-1">
        {days.map((day) => {
          const selected = day.dayIndex === activeDay;
          return (
            <Button key={day.dayIndex} asChild variant={selected ? "primary" : "ghost"} size="sm">
              <Link href={day.href} aria-current={selected ? "date" : undefined}>
                Day {day.dayIndex}
                <span
                  className={cn(
                    "font-normal",
                    selected ? "text-primary-foreground/70" : "text-muted-foreground",
                  )}
                >
                  {day.shortDate}
                </span>
              </Link>
            </Button>
          );
        })}
      </div>
    </nav>
  );
}

export interface PlanViewToggleProps extends React.HTMLAttributes<HTMLElement> {
  activeView: "plan" | "map";
  planHref: string;
  mapHref: string;
}

export function PlanViewToggle({
  activeView,
  planHref,
  mapHref,
  className,
  ...props
}: PlanViewToggleProps) {
  return (
    <nav
      aria-label="Plan view"
      className={cn(
        "flex items-center gap-1 rounded-control border border-border bg-surface p-1 xl:hidden",
        className,
      )}
      {...props}
    >
      <Button asChild size="sm" variant={activeView === "plan" ? "primary" : "ghost"}>
        <Link href={planHref} aria-current={activeView === "plan" ? "page" : undefined}>
          Itinerary
        </Link>
      </Button>
      <Button asChild size="sm" variant={activeView === "map" ? "primary" : "ghost"}>
        <Link href={mapHref} aria-current={activeView === "map" ? "page" : undefined}>
          Map
        </Link>
      </Button>
    </nav>
  );
}

export interface PlanItineraryPaneProps extends React.HTMLAttributes<HTMLElement> {
  day: PlanDayMock;
  places: PlanPlaceMock[];
  selectedPlaceId?: string;
}

export function PlanItineraryPane({
  day,
  places,
  selectedPlaceId,
  className,
  ...props
}: PlanItineraryPaneProps) {
  const placeById = new Map(places.map((place) => [place.id, place]));

  return (
    <section className={cn("min-w-0", className)} aria-labelledby="plan-day-heading" {...props}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="plan-day-heading" className="text-xl font-bold tracking-tight">
            Day {day.dayIndex}: {day.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {day.items.length} scheduled {day.items.length === 1 ? "place" : "places"} · {day.date}
          </p>
        </div>
        <Badge variant="outline">Read-only preview</Badge>
      </div>

      {day.items.length > 0 ? (
        <ol className="mt-5 space-y-4 border-l-2 border-primary-soft pl-5">
          {day.items.map((item) => {
            const place = placeById.get(item.placeId);
            if (!place) return null;
            const Icon = placeIcons[place.icon];
            return (
              <li key={item.id} className="relative">
                <span
                  className="absolute -left-[2.05rem] top-9 flex size-6 items-center justify-center rounded-full border-2 border-background bg-primary text-[10px] font-bold text-primary-foreground"
                  aria-hidden="true"
                >
                  {item.order}
                </span>
                <ItineraryItem
                  time={item.startTime ?? "—"}
                  period={item.period}
                  title={place.name}
                  category={place.category}
                  duration={item.duration}
                  metadata={place.description}
                  note={item.notes ?? place.address}
                  icon={Icon}
                  selected={place.id === selectedPlaceId}
                  readOnly
                  canDrag={false}
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <Card
          variant="dashed"
          className="mt-5 flex min-h-64 flex-col items-center justify-center text-center"
        >
          <MapPin className="size-8 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-lg font-bold">No places scheduled</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            This day is empty in the current read-only itinerary snapshot.
          </p>
        </Card>
      )}
    </section>
  );
}

export interface PlanMapMarker extends PlanPlaceMock {
  order: number;
  href: string;
}

export interface PlanMapPreviewProps extends React.HTMLAttributes<HTMLElement> {
  markers: PlanMapMarker[];
  selectedPlaceId?: string;
}

export function PlanMapPreview({
  markers,
  selectedPlaceId,
  className,
  ...props
}: PlanMapPreviewProps) {
  return (
    <section className={cn("min-w-0", className)} aria-labelledby="plan-map-heading" {...props}>
      <Card padding="none" className="relative min-h-[42rem] overflow-hidden bg-primary-soft">
        <div
          className="absolute inset-0 opacity-45 [background-image:linear-gradient(to_right,var(--surface)_1px,transparent_1px),linear-gradient(to_bottom,var(--surface)_1px,transparent_1px)] [background-size:9rem_9rem]"
          aria-hidden="true"
        />
        <div
          className="absolute -right-28 -top-20 h-[52rem] w-72 rotate-[14deg] bg-surface/45"
          aria-hidden="true"
        />
        <div
          className="absolute -left-16 top-12 size-44 rounded-card-lg border border-primary/10 bg-yellow-soft/45"
          aria-hidden="true"
        />
        <div
          className="absolute -right-10 bottom-10 size-48 rounded-full border border-primary/10 bg-coral-soft/40"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between p-4">
          <div>
            <h2 id="plan-map-heading" className="font-bold">
              Places map
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Marker preview only · no routing</p>
          </div>
          <Badge variant="outline" className="bg-surface/90">
            Static map
          </Badge>
        </div>

        {markers.length > 0 ? (
          markers.map((marker) => {
            const selected = marker.id === selectedPlaceId;
            return (
              <Link
                key={marker.id}
                href={marker.href}
                aria-label={`Select ${marker.name} on the map`}
                aria-current={selected ? "location" : undefined}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                style={{ left: `${marker.marker.x}%`, top: `${marker.marker.y}%` }}
              >
                <span
                  className={cn(
                    "mb-2 block max-w-40 truncate rounded-control border bg-surface px-2.5 py-1 text-xs font-semibold shadow-xs transition-colors",
                    selected
                      ? "border-primary text-primary"
                      : "border-border text-foreground hover:border-primary/40",
                  )}
                >
                  {marker.name}
                </span>
                <span
                  className={cn(
                    "mx-auto flex size-9 items-center justify-center rounded-full border-2 border-surface text-xs font-bold text-primary-foreground shadow-card transition-transform hover:scale-105",
                    selected ? "bg-coral" : "bg-primary",
                  )}
                >
                  {marker.order}
                </span>
              </Link>
            );
          })
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-8 text-center">
            <div className="rounded-card border border-border bg-surface/90 p-5 shadow-card">
              <MapPin className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold">No mapped places for this day</p>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
