import { createElement, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { TripOverviewMap } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-map";
import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";
import { formatCalendarDate } from "@/shared/format/date";
import { plural } from "@/shared/format/plural";
import { Avatar } from "@/shared/ui/avatar";
import { buttonVariants } from "@/shared/ui/button";
import { TripCover } from "@/shared/ui/trip-cover";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import type { ItineraryDto, PlaceDto } from "@/modules/planning/domain/dto";
import { formatMoney } from "@/shared/money/format-money";
import type { listTripMembers, getTripForUser } from "@/modules/trips/server";
import {
  spendingComposition,
  tripCalendarState,
  type TripCalendarState,
} from "@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-data";
import { cn } from "@/shared/utils";

type Trip = Awaited<ReturnType<typeof getTripForUser>>;
type Members = Awaited<ReturnType<typeof listTripMembers>>;

// Category colors are theme tokens (UI-02), so the bar follows light/dark.
const categoryColors = [
  "var(--primary-fill)",
  "var(--accent-coral)",
  "var(--accent-yellow)",
  "var(--text-muted)",
];

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";
const panelHeading = "font-display text-2xl font-extrabold tracking-[-0.02em] sm:text-[1.625rem]";
const textLink =
  "inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-primary hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function ExpenseCategoryGlyph({ category }: { category: string | null }) {
  return createElement(expenseCategoryIcon(category), { size: 18, "aria-hidden": true });
}

function timelineCopy(state: TripCalendarState, startDate: string, endDate: string) {
  if (state.status === "upcoming") {
    return {
      title: "Your trip starts soon",
      detail: `Departs ${formatCalendarDate(startDate)}`,
      figure: String(state.daysUntilStart),
      unit: state.daysUntilStart === 1 ? "day to go" : "days to go",
    };
  }
  if (state.status === "ongoing") {
    return {
      title: "You are on the road",
      detail: `Started ${formatCalendarDate(startDate)}`,
      figure: `Day ${state.dayNumber}`,
      unit: `of ${state.totalDays}`,
    };
  }
  return {
    title: "This trip has ended",
    detail: `Ended ${formatCalendarDate(endDate)}`,
    figure: "",
    unit: "Completed",
  };
}

export function TripOverviewBento({
  trip,
  members,
  itinerary,
  places,
  expenses,
  today,
  routeBase,
  photos,
}: {
  trip: Trip;
  members: Members;
  itinerary: ItineraryDto;
  places: PlaceDto[];
  expenses: ExpenseDto[] | null;
  today: string;
  /** Kept for callers; the overview no longer greets by name. */
  userName?: string;
  routeBase: `/trips/${string}`;
  /** Wave D: the photos panel, shown right under the ticket (it stays near the top on a phone). */
  photos?: ReactNode;
}) {
  const departure = tripCalendarState(trip.startDate, trip.endDate, today);
  const timeline = timelineCopy(departure, trip.startDate, trip.endDate);
  const composition = expenses ? spendingComposition(expenses, trip.currency) : null;
  const validPlaces = places.filter(
    (place) =>
      Number.isFinite(place.latitude) &&
      Number.isFinite(place.longitude) &&
      Math.abs(place.latitude) <= 90 &&
      Math.abs(place.longitude) <= 180,
  );
  const validPlaceIds = new Set(validPlaces.map((place) => place.id));
  const placeById = new Map(places.map((place) => [place.id, place]));
  const routePlaceIds = itinerary.days.flatMap((day) =>
    day.items
      .filter((item) => !item.removedPlace && validPlaceIds.has(item.placeId))
      .map((item) => item.placeId),
  );
  const activeDays = itinerary.days.filter(
    (day) =>
      day.items.some((item) => !item.removedPlace && placeById.has(item.placeId)) ||
      Boolean(day.notes),
  );
  const featuredDays = activeDays.slice(0, 2);
  const stopCount = itinerary.days.reduce(
    (total, day) =>
      total + day.items.filter((item) => !item.removedPlace && placeById.has(item.placeId)).length,
    0,
  );
  const totalDays =
    departure.status === "ongoing"
      ? departure.totalDays
      : Math.round(
          (Date.parse(`${trip.endDate}T00:00:00Z`) - Date.parse(`${trip.startDate}T00:00:00Z`)) /
            86_400_000,
        ) + 1;

  return (
    <section
      className="grid items-start gap-4 pt-6 sm:gap-6 lg:grid-cols-[minmax(0,8fr)_minmax(0,4.5fr)]"
      aria-label="Trip overview"
    >
      <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
        <article
          className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-4 rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[112px_minmax(0,1fr)_15.625rem] sm:gap-x-5"
          aria-labelledby="ov-timeline-title"
        >
          <TripCover
            coverKey={trip.coverKey}
            photo={trip.coverPhoto}
            destination={trip.destination}
            size={800}
            sizes="112px"
            className="my-3 ml-3 h-[84px] rounded-[0.875rem] sm:my-3.5 sm:ml-3.5 sm:h-[104px]"
          />
          <div className="min-w-0 py-3 pr-4 sm:py-5">
            <p className="text-sm font-semibold text-muted-foreground">{timeline.detail}</p>
            <h2
              id="ov-timeline-title"
              className="mt-1 font-display text-xl font-extrabold leading-tight tracking-tight sm:text-2xl"
            >
              {timeline.title}
            </h2>
            <p className="mt-1 text-sm text-secondary-foreground">
              {plural(totalDays, "day")} · {plural(members.length, "traveler")} ·{" "}
              {plural(stopCount, "stop")} planned
            </p>
          </div>
          <div
            className="ticket-stub relative col-span-2 grid min-h-16 place-content-center rounded-b-card-lg px-14 py-3 sm:col-span-1 sm:h-full sm:rounded-bl-none sm:rounded-r-card-lg sm:pl-[1.625rem] sm:pr-[2.875rem]"
            data-testid="trip-countdown"
          >
            <span
              aria-hidden="true"
              className="absolute -left-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-left-3.5 sm:-top-[13px]"
            />
            <span
              aria-hidden="true"
              className="absolute -right-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-bottom-[13px] sm:-left-3.5 sm:right-auto sm:top-auto"
            />
            {departure.status === "completed" ? (
              <span className="-rotate-[8deg] rounded-xl px-3.5 py-1.5 font-condensed text-xl font-extrabold text-stamp shadow-[inset_0_0_0_3px_var(--stamp)] sm:text-[1.625rem]">
                {timeline.unit}
              </span>
            ) : (
              <span className="grid grid-flow-col items-baseline gap-2.5">
                <span className="inline-block -rotate-[7deg] font-condensed text-5xl font-extrabold leading-none tracking-[-0.03em] sm:text-[4.5rem]">
                  {timeline.figure}
                </span>
                <span className="whitespace-nowrap font-condensed text-[1.375rem] font-extrabold leading-none">
                  {timeline.unit}
                </span>
              </span>
            )}
          </div>
        </article>

        {photos}
        <article
          className="rounded-card-lg bg-board p-5 text-board-foreground sm:p-[1.875rem]"
          aria-labelledby="ov-itinerary-title"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2
              id="ov-itinerary-title"
              className="font-display text-[1.75rem] font-extrabold tracking-[-0.02em] sm:text-[2rem]"
            >
              Days & activities
            </h2>
            <span className="text-sm text-board-muted">{plural(activeDays.length, "day")}</span>
          </div>
          {featuredDays.length === 0 ? (
            <div className="mt-4 rounded-2xl border-2 border-dashed border-board-foreground/20 p-6">
              <p className="font-condensed text-3xl font-extrabold">No activities yet</p>
              <p className="mt-2 text-board-muted">
                Add the first place and the board fills in for everyone.
              </p>
            </div>
          ) : (
            <ol className="mt-3">
              {featuredDays.map((day) => {
                const items = day.items.filter(
                  (item) => !item.removedPlace && placeById.has(item.placeId),
                );
                return (
                  <li key={day.id} className="mt-4">
                    <h3 className="text-sm font-semibold text-board-muted">
                      Day {day.dayIndex} · {formatCalendarDate(day.date, { year: false })}
                    </h3>
                    {items.length === 0 && day.notes ? (
                      <p className="mt-2 rounded-[0.875rem] bg-board-raised px-4 py-3 text-board-muted">
                        {day.notes}
                      </p>
                    ) : null}
                    <ol>
                      {items.slice(0, 4).map((item, index) => {
                        const place = placeById.get(item.placeId)!;
                        return (
                          <li
                            key={item.id}
                            className="mt-2 grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 rounded-[0.875rem] bg-board-raised px-3.5 py-3 sm:grid-cols-[5.75rem_minmax(0,1fr)] sm:px-[1.125rem]"
                          >
                            <span
                              className={cn(
                                "font-condensed text-2xl font-extrabold sm:text-[2rem]",
                                item.startTime ? "text-board-accent" : "text-board-muted",
                              )}
                            >
                              {item.startTime ?? (
                                <>
                                  <span className="sr-only">Stop </span>
                                  {index + 1}
                                </>
                              )}
                            </span>
                            <span className="min-w-0">
                              <span className="block font-condensed text-[1.3125rem] font-extrabold leading-tight sm:text-[1.625rem]">
                                {place.name}
                              </span>
                              {place.category || item.notes ? (
                                <span className="mt-1 block truncate text-[0.8125rem] text-board-muted">
                                  {item.notes || place.category}
                                </span>
                              ) : null}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                    {items.length > 4 ? (
                      <p className="mt-2 text-sm text-board-muted">
                        +{plural(items.length - 4, "more stop")}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
          {activeDays.length > featuredDays.length ? (
            <p className="mt-4 text-sm text-board-muted">
              And {plural(activeDays.length - featuredDays.length, "more day", "more days")}
            </p>
          ) : null}
          <Link
            href={`${routeBase}/plan`}
            className="mt-4 inline-flex min-h-10 items-center gap-1.5 font-bold text-board-foreground hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {featuredDays.length ? "Open the plan" : "Add a place"}{" "}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </article>

        <article className={panel} aria-labelledby="ov-map-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="ov-map-title" className={panelHeading}>
              Destinations
            </h2>
            <Link href={`${routeBase}/plan`} className={textLink}>
              Open map and plan <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-4 h-60 overflow-hidden rounded-2xl bg-surface-muted">
            {validPlaces.length > 0 ? (
              <TripOverviewMap places={validPlaces} routePlaceIds={routePlaceIds} />
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-muted-foreground">
                <p>{places.length ? "No map locations yet" : "No destinations yet"}</p>
              </div>
            )}
          </div>
          {places.length > 0 ? (
            <ul className="mt-2 grid gap-x-6 sm:grid-cols-2" aria-label="Saved destinations">
              {places.slice(0, 6).map((place, index) => (
                <li
                  key={place.id}
                  className="flex items-center gap-3 py-3 shadow-[0_1px_0_var(--border)]"
                  title={place.name}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-muted font-condensed text-lg font-extrabold text-secondary-foreground"
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{place.name}</span>
                    {place.category || place.address ? (
                      <span className="block truncate text-[0.8125rem] text-muted-foreground">
                        {[place.category, place.address].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {places.length > 6 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              +{plural(places.length - 6, "more place", "more places")}
            </p>
          ) : null}
        </article>
      </div>

      <aside className="flex min-w-0 flex-col gap-4 sm:gap-6" aria-label="Money and group">
        <article className={panel} aria-labelledby="ov-spend-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="ov-spend-title" className={panelHeading}>
              Spending
            </h2>
            <Link href={`${routeBase}/expenses`} className={textLink}>
              All expenses <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {composition === null ? (
            <p className="mt-4 text-muted-foreground">Currency not supported yet</p>
          ) : composition.categories.length === 0 ? (
            <p className="mt-4 text-muted-foreground">No expenses yet</p>
          ) : (
            <>
              <p className="mt-3 text-sm font-semibold text-muted-foreground">Trip total</p>
              <p className="mt-1.5 font-condensed text-[2.375rem] font-extrabold leading-none">
                {formatMoney(composition.total, trip.currency)}
              </p>
              <div
                className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full"
                role="img"
                aria-label={`Spending breakdown: ${composition.categories.map((item) => `${item.label} ${item.percent}%`).join(", ")}`}
              >
                {composition.categories.map((category, index) => (
                  <i
                    key={category.label}
                    className="block h-full"
                    style={{
                      width: `${category.percent}%`,
                      backgroundColor: categoryColors[index % categoryColors.length],
                    }}
                  />
                ))}
              </div>
              <ul className="mt-4 grid gap-2.5" data-testid="spending-legend">
                {composition.categories.map((category, index) => (
                  <li
                    key={category.label}
                    className="flex items-center gap-2 text-sm text-secondary-foreground"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: categoryColors[index % categoryColors.length] }}
                    />
                    <span className="truncate">{category.label}</span>
                    <span className="ml-auto font-condensed text-lg font-extrabold text-foreground">
                      {formatMoney(category.amount, trip.currency)}
                    </span>
                    <span className="w-11 text-right tabular-nums">{category.percent}%</span>
                  </li>
                ))}
              </ul>
              <Link
                href={`${routeBase}/expenses`}
                className={cn(buttonVariants({ variant: "secondary" }), "mt-5 w-full")}
              >
                Settle up
              </Link>
            </>
          )}
        </article>

        <article className={panel} aria-labelledby="ov-recent-title">
          <h2 id="ov-recent-title" className={panelHeading}>
            Recent expenses
          </h2>
          {expenses === null ? (
            <p className="mt-4 text-muted-foreground">Currency not supported yet</p>
          ) : expenses.length === 0 ? (
            <p className="mt-4 text-muted-foreground">No expenses yet</p>
          ) : (
            <ul className="mt-2">
              {expenses.slice(0, 4).map((expense) => (
                <li
                  key={expense.id}
                  className="flex items-center gap-3 py-3.5 shadow-[0_1px_0_var(--border)] last:shadow-none"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-muted text-secondary-foreground"
                  >
                    <ExpenseCategoryGlyph category={expense.category} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold" title={expense.description}>
                      {expense.description}
                    </span>
                    <span className="block truncate text-[0.8125rem] text-muted-foreground">
                      {expense.category?.trim() || "Uncategorized"}
                    </span>
                  </span>
                  <strong className="shrink-0 font-condensed text-[1.375rem] font-extrabold">
                    {formatMoney(expense.amount, trip.currency)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
          <Link href={`${routeBase}/expenses`} className={cn(textLink, "mt-2")}>
            View all expenses <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </article>

        <article className={panel} aria-labelledby="ov-people-title">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="ov-people-title" className={panelHeading}>
              Your group
            </h2>
            <span className="text-sm text-muted-foreground">
              {members.length === 1
                ? "Just you so far"
                : `${plural(members.length, "person", "people")} on this trip`}
            </span>
          </div>
          <ul className="mt-2">
            {members.slice(0, 5).map((member) => (
              <li
                key={member.userId}
                className="flex items-center gap-3 py-3 shadow-[0_1px_0_var(--border)]"
              >
                <Avatar
                  name={member.nickname ?? member.name ?? "Member"}
                  seed={member.userId}
                  src={member.image ?? undefined}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate font-bold">
                  {member.nickname ?? member.name ?? "Member"}
                </span>
                {member.role === "OWNER" ? (
                  <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs font-bold text-background">
                    Owner
                  </span>
                ) : (
                  <span className="text-[0.8125rem] text-muted-foreground">Member</span>
                )}
              </li>
            ))}
          </ul>
          {members.length > 5 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              And {plural(members.length - 5, "more member", "more members")}
            </p>
          ) : null}
          <p className="mt-3 text-[0.8125rem] text-muted-foreground">
            {trip.planMode === "EDIT"
              ? "Everyone can edit the plan"
              : "Only the owner edits the plan"}
          </p>
          <Link href={`${routeBase}/members`} className={cn(textLink, "mt-1")}>
            View members <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </article>
      </aside>
    </section>
  );
}
