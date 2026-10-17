import Link from "next/link";
import { ArrowUpRight, MapPin, Plus } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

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

export type TripTiming = "ongoing" | "upcoming" | "completed";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

function dateParts(value: string) {
  return Object.fromEntries(
    dateFormatter
      .formatToParts(new Date(`${value.slice(0, 10)}T12:00:00Z`))
      .filter((part) => part.type === "day" || part.type === "month")
      .map((part) => [part.type, part.value]),
  ) as { day: string; month: string };
}

export function formatTripDates(startDate: string, endDate: string) {
  const start = dateParts(startDate);
  const end = dateParts(endDate);
  const startYear = startDate.slice(0, 4);
  const endYear = endDate.slice(0, 4);
  if (startYear !== endYear) {
    return `${start.day}/${start.month}/${startYear}–${end.day}/${end.month}/${endYear}`;
  }
  const sameMonth = start.month === end.month;
  return sameMonth
    ? `${start.day}–${end.day}/${end.month}`
    : `${start.day}/${start.month}–${end.day}/${end.month}`;
}

export function getTripTiming(trip: TripListItem, referenceDate: string): TripTiming {
  const day = referenceDate.slice(0, 10);
  if (day < trip.startDate.slice(0, 10)) return "upcoming";
  if (day > trip.endDate.slice(0, 10)) return "completed";
  return "ongoing";
}

function getCountdown(startDate: string, referenceDate: string) {
  const days = Math.ceil(
    (Date.parse(`${startDate.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${referenceDate.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
  return days === 1 ? "Departs tomorrow" : `${days} days to go`;
}

function getCover(destination: string) {
  const place = destination.toLocaleLowerCase("vi-VN");
  if (/phú quốc|nha trang|vũng tàu|đà nẵng/.test(place)) {
    return { emoji: "🏖️", tone: "from-[#dbe6ff] to-[#fcded6]" };
  }
  if (/hội an|huế|hà nội/.test(place)) {
    return { emoji: "🏮", tone: "from-[#fcded6] to-[#fff0da]" };
  }
  return { emoji: "🌲", tone: "from-[#dce5f8] to-[#f7e4d7]" };
}

export function TripRow({ trip, referenceDate }: { trip: TripListItem; referenceDate: string }) {
  const timing = getTripTiming(trip, referenceDate);
  const cover = getCover(trip.destination);
  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        href={`/trips/${trip.id}`}
        aria-label={`Open trip ${trip.name}`}
        className="group grid min-h-32 grid-cols-[74px_minmax(0,1fr)_auto] items-center gap-4 rounded-control px-2 py-4 outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[88px_minmax(0,1fr)_142px_120px_28px] sm:gap-5 sm:px-3"
      >
        <span
          className={cn(
            "flex size-[74px] items-center justify-center rounded-control bg-gradient-to-br text-3xl sm:size-[88px]",
            cover.tone,
          )}
          aria-hidden="true"
        >
          {cover.emoji}
        </span>
        <span className="min-w-0">
          <span className="block text-base font-bold leading-6 text-foreground group-hover:text-primary sm:text-lg">
            {trip.name}
          </span>
          <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground sm:text-sm">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{trip.destination}</span>
          </span>
          {trip.description && (
            <span className="mt-1 block truncate text-xs text-muted-foreground sm:hidden">
              {trip.description}
            </span>
          )}
          <span className="mt-2 block text-xs text-muted-foreground sm:hidden">
            {formatTripDates(trip.startDate, trip.endDate)} ·{" "}
            {timing === "upcoming"
              ? getCountdown(trip.startDate, referenceDate)
              : timing === "ongoing"
                ? "Ongoing"
                : "Completed"}
          </span>
        </span>
        <span className="hidden text-sm font-medium text-secondary-foreground sm:block">
          {formatTripDates(trip.startDate, trip.endDate)}
        </span>
        <span className="hidden text-xs font-semibold text-primary sm:block">
          {timing === "upcoming"
            ? getCountdown(trip.startDate, referenceDate)
            : timing === "ongoing"
              ? "Ongoing"
              : "Completed"}
        </span>
        <ArrowUpRight
          className="size-5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

export function EmptyTrips({ createHref }: { createHref: string }) {
  return (
    <section
      className="mt-8 rounded-card border border-border bg-surface px-6 py-12 sm:px-10"
      aria-labelledby="empty-trips-title"
    >
      <span className="text-4xl" aria-hidden="true">
        🧳
      </span>
      <h2 id="empty-trips-title" className="mt-5 font-display text-2xl font-semibold">
        Your first trip starts here.
      </h2>
      <p className="mt-2 max-w-lg text-sm leading-7 text-muted-foreground">
        Choose a destination and dates. You can invite your group to plan together later.
      </p>
      <Button asChild className="mt-6">
        <Link href={createHref}>
          <Plus aria-hidden="true" />
          Create trip
        </Link>
      </Button>
    </section>
  );
}
