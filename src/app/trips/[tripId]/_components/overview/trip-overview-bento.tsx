import { createElement } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  MapPin,
  ReceiptText,
  UsersRound,
  Wallet,
} from "lucide-react";

import { TripOverviewMap } from "@/app/trips/[tripId]/_components/overview/trip-overview-map";
import { formatTripDates } from "@/modules/trips/ui/directory/trip-directory";
import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";
import { formatCalendarDate } from "@/shared/format/date";
import { plural } from "@/shared/format/plural";
import { Avatar } from "@/shared/ui/avatar";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import type { ItineraryDto, PlaceDto } from "@/modules/planning/domain/dto";
import { formatMoney } from "@/shared/money/format-money";
import type { listTripMembers, getTripForUser } from "@/modules/trips/server";
import {
  spendingComposition,
  tripCalendarState,
  tripOverviewHeroCopy,
  type TripCalendarState,
} from "@/app/trips/[tripId]/_components/overview/trip-overview-data";

type Trip = Awaited<ReturnType<typeof getTripForUser>>;
type Members = Awaited<ReturnType<typeof listTripMembers>>;

const categoryColors = ["#204ecf", "#f26749", "#ea9836", "#83a5f2"];

function donutGradient(percentages: number[]): string {
  let offset = 0;
  const stops = percentages.map((percent, index) => {
    const start = offset;
    offset += percent;
    return `${categoryColors[index]} ${start}% ${offset}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function ExpenseCategoryGlyph({ category }: { category: string | null }) {
  // Picks one of a fixed set of lucide icons; createElement avoids a render-time component alias.
  return createElement(expenseCategoryIcon(category), { size: 14, "aria-hidden": true });
}

function DepartureText({ state }: { state: TripCalendarState }) {
  if (state.status === "upcoming") {
    return (
      <>
        <span className="ov-departure-number">{state.daysUntilStart}</span>{" "}
        <span className="ov-departure-unit">
          {state.daysUntilStart === 1 ? "day away" : "days to go"}
        </span>
      </>
    );
  }
  if (state.status === "ongoing") {
    return (
      <>
        <span className="ov-departure-word">Day {state.dayNumber}</span>{" "}
        <span className="ov-departure-unit">of {state.totalDays}</span>
      </>
    );
  }
  return (
    <>
      <span className="ov-departure-word">Finished</span>{" "}
      <span className="ov-departure-unit">This trip has ended</span>
    </>
  );
}

export function TripOverviewBento({
  trip,
  members,
  itinerary,
  places,
  expenses,
  today,
  userName,
  routeBase,
}: {
  trip: Trip;
  members: Members;
  itinerary: ItineraryDto;
  places: PlaceDto[];
  expenses: ExpenseDto[] | null;
  today: string;
  userName: string;
  routeBase: `/trips/${string}`;
}) {
  const departure = tripCalendarState(trip.startDate, trip.endDate, today);
  const heroCopy = tripOverviewHeroCopy(departure.status, trip.destination);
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
  const featuredDays = activeDays.slice(0, 3);

  return (
    <section className="trip-overview-grid" aria-label="Trip overview">
      <article className="ov-card ov-hero" aria-labelledby="trip-title">
        <div className="ov-hero-art" aria-hidden="true">
          <svg viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice">
            <circle cx="470" cy="81" r="55" fill="#F26749" />
            <path
              d="M-30 328 138 140 244 248 344 108 665 415"
              fill="none"
              stroke="rgba(255,255,255,.11)"
              strokeWidth="47"
              strokeLinejoin="round"
            />
            <path
              d="M-30 328 138 140 244 248 344 108 665 415"
              fill="none"
              stroke="rgba(255,255,255,.38)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M23 350C136 238 194 340 281 241s124-13 250-144"
              fill="none"
              stroke="rgba(255,255,255,.72)"
              strokeWidth="2"
              strokeDasharray="7 10"
            />
          </svg>
        </div>
        <div className="ov-hero-top">
          <span className="ov-overline text-white/85">YOUR TRIP</span>
          <span className="ov-hero-destination">
            <MapPin size={14} aria-hidden="true" />
            {trip.destination}
          </span>
        </div>
        <div className="ov-hero-content">
          <p className="text-sm text-white/80">
            Hello {userName}, {heroCopy.greeting}
          </p>
          <h1
            id="trip-title"
            className="ov-hero-title mt-3 break-words font-display text-[clamp(1.9rem,3vw,3.2rem)] font-bold leading-[1.09] tracking-[-0.04em]"
            title={trip.name}
          >
            {trip.name}
          </h1>
          <p className="mt-3 line-clamp-2 max-w-[35rem] text-sm leading-6 text-white/85">
            {trip.description?.trim() || heroCopy.fallback}
          </p>
        </div>
        <div className="ov-hero-footer">
          <span className="inline-flex items-center gap-2 text-sm">
            <CalendarDays size={16} aria-hidden="true" />
            {formatTripDates(trip.startDate, trip.endDate)}
          </span>
          <Link href={`${routeBase}/plan`} className="ov-hero-link">
            View plan <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </article>

      <article className="ov-card ov-spend" aria-labelledby="ov-spend-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <Wallet size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-spend-title">Spending breakdown</h2>
        </div>
        {composition === null ? (
          <div className="ov-empty">
            <p>This trip&apos;s currency does not support expense tracking yet.</p>
          </div>
        ) : composition.categories.length === 0 ? (
          <div className="ov-empty">
            <p>No expenses have been recorded yet.</p>
            <Link href={`${routeBase}/expenses`} className="ov-text-link">
              Open expenses <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <p className="ov-total-label">TOTAL SPENT</p>
            <p className="ov-total tabular-nums">{formatMoney(composition.total, trip.currency)}</p>
            <div
              className="ov-donut"
              role="img"
              aria-label={`Spending breakdown: ${composition.categories.map((item) => `${item.label} ${item.percent}%`).join(", ")}`}
              style={{
                background: donutGradient(composition.categories.map((item) => item.percent)),
              }}
            >
              <span className="ov-donut-center">
                <span>{composition.categories.length}</span>
                <small>{composition.categories.length === 1 ? "category" : "categories"}</small>
              </span>
            </div>
            <ul className="ov-legend">
              {composition.categories.map((category, index) => (
                <li
                  key={category.label}
                  title={`${category.label}: ${formatMoney(category.amount, trip.currency)}`}
                >
                  <span
                    className="ov-legend-dot"
                    style={{ backgroundColor: categoryColors[index] }}
                  />
                  <span className="truncate">{category.label}</span>
                  <strong>{category.percent}%</strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </article>

      <article className="ov-card ov-recent" aria-labelledby="ov-recent-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <ReceiptText size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-recent-title">Recent expenses</h2>
        </div>
        {expenses === null ? (
          <p className="ov-empty">Expenses cannot be displayed in this currency yet.</p>
        ) : expenses.length === 0 ? (
          <p className="ov-empty">Your group&apos;s newest expenses will appear here.</p>
        ) : (
          <ul className="ov-expense-list">
            {expenses.slice(0, 4).map((expense) => (
              <li key={expense.id}>
                <span className="ov-expense-marker" aria-hidden="true">
                  <ExpenseCategoryGlyph category={expense.category} />
                </span>
                <span className="min-w-0">
                  <span
                    className="line-clamp-2 font-medium leading-snug"
                    title={expense.description}
                  >
                    {expense.description}
                  </span>
                  <span className="block truncate text-xs ov-muted">
                    {expense.category?.trim() || "Uncategorized"}
                  </span>
                </span>
                <strong className="shrink-0 text-sm tabular-nums">
                  {formatMoney(expense.amount, trip.currency)}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <Link href={`${routeBase}/expenses`} className="ov-text-link mt-auto">
          View all expenses <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </article>

      <article className="ov-card ov-departure" aria-labelledby="ov-departure-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <Compass size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-departure-title">Trip timeline</h2>
        </div>
        <div className="ov-count-ring">
          <div className="ov-count-inner">
            <DepartureText state={departure} />
          </div>
        </div>
        <p className="ov-departure-date">
          {departure.status === "upcoming" ? "Departs" : "Started"}{" "}
          {formatCalendarDate(trip.startDate)}
        </p>
      </article>

      <article className="ov-card ov-map" aria-labelledby="ov-map-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <MapPin size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-map-title">Destinations</h2>
          <span className="ov-heading-count">{places.length}</span>
        </div>
        <div className="ov-map-canvas">
          {validPlaces.length > 0 ? (
            <TripOverviewMap places={validPlaces} routePlaceIds={routePlaceIds} />
          ) : (
            <div className="ov-map-empty">
              <MapPin size={30} aria-hidden="true" />
              <p>
                {places.length
                  ? "No valid coordinates are available for the map yet."
                  : "No destinations have been added to this trip yet."}
              </p>
            </div>
          )}
        </div>
        {places.length > 0 ? (
          <ul className="ov-place-list" aria-label="Saved destinations">
            {places.slice(0, 4).map((place) => (
              <li key={place.id} title={place.name}>
                <span aria-hidden="true" />
                {place.name}
              </li>
            ))}
            {places.length > 4 ? (
              <li>+{plural(places.length - 4, "more place", "more places")}</li>
            ) : null}
          </ul>
        ) : null}
        <Link href={`${routeBase}/plan`} className="ov-text-link">
          Open map and plan <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </article>

      <article className="ov-card ov-itinerary" aria-labelledby="ov-itinerary-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <CalendarDays size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-itinerary-title">Days & activities</h2>
          <span className="ov-heading-count">{plural(activeDays.length, "day")}</span>
        </div>
        {featuredDays.length === 0 ? (
          <div className="ov-itinerary-empty">
            <p>
              There are no activities in the plan yet. Start with a place your group wants to
              explore.
            </p>
          </div>
        ) : (
          <ol className="ov-day-list">
            {featuredDays.map((day) => {
              const stops = day.items
                .filter((item) => !item.removedPlace && placeById.has(item.placeId))
                .map((item) => placeById.get(item.placeId)!.name);
              return (
                <li key={day.id}>
                  <span className="ov-day-badge">Day {day.dayIndex}</span>
                  <div className="min-w-0">
                    <h3>{formatCalendarDate(day.date, { year: false })}</h3>
                    <p>
                      {stops.length ? stops.slice(0, 3).join(" · ") : day.notes}
                      {stops.length > 3 ? ` · +${plural(stops.length - 3, "stop")}` : ""}
                    </p>
                    {stops.length > 0 && day.notes ? (
                      <p className="ov-day-note">{day.notes}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {activeDays.length > featuredDays.length ? (
          <p className="ov-more-days">
            And {plural(activeDays.length - featuredDays.length, "more day", "more days")} in the
            plan
          </p>
        ) : null}
        <Link href={`${routeBase}/plan`} className="ov-text-link mt-auto">
          View full plan <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </article>

      <article className="ov-card ov-people" aria-labelledby="ov-people-title">
        <div className="ov-card-heading">
          <span className="ov-heading-icon">
            <UsersRound size={18} aria-hidden="true" />
          </span>
          <h2 id="ov-people-title">Your group</h2>
          <span className="ov-heading-count">{members.length}</span>
        </div>
        <p className="ov-people-intro">
          {members.length === 1
            ? "Every journey starts with you."
            : `${plural(members.length, "person", "people")} planning this trip together.`}
        </p>
        <ul className="ov-people-list">
          {members.slice(0, 5).map((member) => (
            <li key={member.userId}>
              <Avatar
                name={member.nickname ?? member.name ?? "Member"}
                seed={member.userId}
                src={member.image ?? undefined}
                size="sm"
                aria-hidden="true"
              />
              <span className="min-w-0 truncate">{member.nickname ?? member.name ?? "Member"}</span>
              <small>{member.role === "OWNER" ? "Trip owner" : "Member"}</small>
            </li>
          ))}
        </ul>
        {members.length > 5 ? (
          <p className="ov-people-more">
            And {plural(members.length - 5, "more member", "more members")}
          </p>
        ) : null}
        <p className="ov-people-mode">
          {trip.planMode === "EDIT"
            ? "Everyone can edit the plan"
            : "Members can view the plan; the owner manages edits"}
        </p>
        <Link href={`${routeBase}/members`} className="ov-text-link mt-auto">
          View members <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </article>
    </section>
  );
}
