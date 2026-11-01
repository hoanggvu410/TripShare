import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Compass,
  Copy,
  Eye,
  Heart,
  MapPin,
  MessageCircle,
  Search,
  Sparkles,
  X,
} from "lucide-react";

import { formatInstant } from "@/shared/format/date";
import { plural } from "@/shared/format/plural";
import { Avatar } from "@/shared/ui/avatar";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { TripCover } from "@/shared/ui/trip-cover";
import { PlanCardMenu } from "@/modules/community/ui/explore/plan-card-menu";
import type {
  PublicPlanEngagementDto,
  PublicPlanListItemDto,
} from "@/modules/community/domain/dto";
import { formatEngagementCount, type PublicPlanSort } from "@/modules/community/domain/engagement";
import { cn } from "@/shared/utils";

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

  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;

  // Same UTC calendar basis as the relative labels above.
  return formatInstant(publishedAt, "date", "UTC");
}

export interface DiscoverHeroProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  /** Up to four destinations to search with one click (M9-F7 S1). */
  suggestions?: readonly string[];
  /** Wave A: "Plan with AI" under the search; the page passes the server flag. */
  planDraftEnabled?: boolean;
  /** Where "Plan with AI" leads; signed-out visitors go through sign-in first (plan 30 §4.4). */
  planDraftHref?: string;
}

export function DiscoverHero({
  query,
  suggestions = [],
  planDraftEnabled = false,
  planDraftHref = "/trips/new/draft",
  className,
  ...props
}: DiscoverHeroProps) {
  return (
    <section className={cn("pb-10 pt-6 text-center sm:pb-12 sm:pt-14", className)} {...props}>
      <h1 className="mx-auto max-w-4xl font-display text-[3.375rem] font-extrabold leading-[0.92] tracking-[-0.045em] sm:text-[6.5rem]">
        Where to next?
      </h1>
      <p className="mt-3 text-[1.0625rem] text-secondary-foreground">
        Real trips other groups planned, ready to copy into yours.
      </p>

      <form
        action="/discover"
        role="search"
        className="mx-auto mt-8 flex max-w-[42.5rem] items-center gap-2 rounded-full bg-surface p-1.5 shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] focus-within:ring-2 focus-within:ring-ring"
      >
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search itineraries</span>
          <Search
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Search a destination"
            className="h-12 w-full rounded-full bg-transparent pl-12 pr-3 text-[1.0625rem] outline-none placeholder:text-muted-foreground"
          />
        </label>
        <Button type="submit" size="lg" className="shrink-0 rounded-full px-6">
          Search
        </Button>
      </form>

      {suggestions.length ? (
        <ul
          className="mx-auto mt-[1.125rem] flex max-w-2xl flex-wrap justify-center gap-2"
          aria-label="Suggested destinations"
        >
          {suggestions.map((destination) => (
            <li key={destination}>
              <Link
                href={buildDiscoverHref({ query: destination })}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-muted px-4 text-[0.9375rem] font-bold outline-none transition-[background-color,transform] hover:-translate-y-px hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none"
              >
                <MapPin aria-hidden="true" className="size-3.5 text-stamp" />
                {destination}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {planDraftEnabled ? (
        <p className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-secondary-foreground">
          No plan to copy?
          <Link href={planDraftHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Sparkles aria-hidden="true" />
            Plan with AI
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export interface DiscoverHrefInput {
  query?: string;
  destination?: string;
  durationDays?: string;
  /** Only "likes" is written; "newest" is the default and stays out of URLs. */
  sort?: PublicPlanSort;
  cursor?: string;
}

export function buildDiscoverHref({
  query,
  destination,
  durationDays,
  sort,
  cursor,
}: DiscoverHrefInput = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (destination) params.set("destination", destination);
  if (durationDays) params.set("durationDays", durationDays);
  if (sort === "likes") params.set("sort", "likes");
  if (cursor) params.set("cursor", cursor);
  const serialized = params.toString();
  return serialized ? `/discover?${serialized}` : "/discover";
}

export interface PublicPlanFiltersProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  destination: string;
  durationDays: string;
  sort?: PublicPlanSort;
}

export function PublicPlanFilters({
  query,
  destination,
  durationDays,
  sort,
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
                href={buildDiscoverHref({ query, durationDays, sort })}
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
                href={buildDiscoverHref({ query, destination, sort })}
                aria-label={`Remove ${durationDays}-day filter`}
              >
                {durationDays} {durationDays === "1" ? "day" : "days"}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href={buildDiscoverHref({ sort })}>Clear filters</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function CardStat({ icon, count, noun }: { icon: React.ReactNode; count: number; noun: string }) {
  return (
    <li className="inline-flex items-center gap-1">
      {icon}
      <span className="sr-only">{plural(count, noun)}</span>
      <span aria-hidden="true" className="tabular-nums">
        {formatEngagementCount(count)}
      </span>
    </li>
  );
}

function CardEngagement({ engagement }: { engagement: PublicPlanEngagementDto }) {
  return (
    <ul
      aria-label="Engagement"
      className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 px-1.5 text-[0.8125rem] text-muted-foreground"
    >
      <CardStat
        icon={<Heart aria-hidden="true" className="size-3.5" />}
        count={engagement.likeCount}
        noun="like"
      />
      <CardStat
        icon={<MessageCircle aria-hidden="true" className="size-3.5" />}
        count={engagement.commentCount}
        noun="comment"
      />
      <CardStat
        icon={<Eye aria-hidden="true" className="size-3.5" />}
        count={engagement.viewCount}
        noun="view"
      />
      <CardStat
        icon={<Copy aria-hidden="true" className="size-3.5" />}
        count={engagement.cloneCount}
        noun="clone"
      />
    </ul>
  );
}

export interface PublicPlanCardProps extends React.HTMLAttributes<HTMLElement> {
  plan: PublicPlanListItemDto;
  referenceDate: string;
  /** `eager` for cards in the first row, which are above the fold (plan 26 §3.4); else lazy. */
  coverLoading?: "lazy" | "eager";
  /** Signed-in viewers clone from the card menu; others are sent to login first. */
  isAuthenticated?: boolean;
}

/** Cards in the first rendered row (up to four columns) load their cover eagerly. */
export const EAGER_COVER_CARD_COUNT = 4;

export function PublicPlanCard({
  plan,
  referenceDate,
  coverLoading = "lazy",
  isAuthenticated = false,
  className,
  ...props
}: PublicPlanCardProps) {
  const sharedLabel = formatPublishedContext(plan.publishedAt, referenceDate);
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col rounded-[1.375rem] bg-surface p-3 pb-[1.125rem] shadow-[inset_0_0_0_1px_var(--border)] transition-[box-shadow,transform] duration-200 hover:-translate-y-[3px] hover:shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] motion-reduce:transform-none",
        className,
      )}
      {...props}
    >
      {/* M9-F7 C2: travel-guide card. The title link covers the card; the menu sits above it. */}
      <div className="relative overflow-hidden rounded-[0.875rem]">
        <div className="transition-[transform,filter] duration-300 ease-out group-hover:scale-[1.04] group-hover:brightness-95 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <TripCover
            coverKey={plan.coverKey}
            destination={plan.destination}
            size={800}
            loading={coverLoading}
            sizes="(min-width: 1280px) 25rem, (min-width: 640px) 50vw, 100vw"
            className="aspect-video w-full"
          />
        </div>
        <span className="absolute bottom-2.5 left-2.5 z-10 rounded-[0.625rem] bg-surface px-2.5 py-1 font-condensed text-lg font-extrabold leading-tight">
          {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
        </span>
        <PlanCardMenu
          publicPlanId={plan.id}
          title={plan.title}
          destination={plan.destination}
          durationDays={plan.durationDays}
          isAuthenticated={isAuthenticated}
          className="absolute right-2.5 top-2.5 z-10"
        />
      </div>

      <h3 className="mt-3.5 truncate px-1.5 font-display text-[1.375rem] font-extrabold leading-tight tracking-[-0.02em]">
        <Link
          href={`/plans/${encodeURIComponent(plan.id)}`}
          title={plan.title}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[1.375rem] focus-visible:ring-2 focus-visible:ring-ring"
        >
          {plan.title}
        </Link>
      </h3>
      {plan.description ? (
        <p className="mt-1.5 line-clamp-2 px-1.5 text-[0.9375rem] leading-6 text-secondary-foreground">
          {plan.description}
        </p>
      ) : null}
      <CardEngagement engagement={plan.engagement} />
      <div className="mt-auto flex items-center gap-2.5 px-1.5 pt-3.5">
        <Avatar name={plan.author.name} size="sm" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{plan.author.name}</p>
        <time
          dateTime={plan.publishedAt}
          className="shrink-0 text-[0.8125rem] text-muted-foreground"
        >
          {sharedLabel}
        </time>
      </div>
    </article>
  );
}

export interface LatestPlansSectionProps extends React.HTMLAttributes<HTMLElement> {
  plans: PublicPlanListItemDto[];
  referenceDate: string;
  nextHref?: string;
  /** True when a search, destination or duration filter is applied. */
  hasActiveFilters?: boolean;
  isAuthenticated?: boolean;
  /** Current ordering (Wave B); "newest" when omitted. */
  sort?: PublicPlanSort;
  /** Links for the two orderings, built from the current filters without a cursor. */
  sortHrefs?: Record<PublicPlanSort, string>;
}

export function LatestPlansSection({
  plans,
  referenceDate,
  nextHref,
  hasActiveFilters = false,
  isAuthenticated = false,
  sort = "newest",
  sortHrefs,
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
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2
          id="latest-plans-heading"
          className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2rem]"
        >
          {sort === "likes" ? "Most liked itineraries" : "Community itineraries"}
        </h2>
        {sortHrefs ? (
          <nav aria-label="Sort itineraries" className="flex items-center gap-2">
            {(
              [
                ["newest", "Newest"],
                ["likes", "Most liked"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                asChild
                size="sm"
                variant={sort === value ? "primary" : "secondary"}
              >
                <Link href={sortHrefs[value]} aria-current={sort === value ? "page" : undefined}>
                  {label}
                </Link>
              </Button>
            ))}
          </nav>
        ) : null}
      </div>

      {plans.length > 0 ? (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {plans.map((plan, index) => (
            <PublicPlanCard
              key={plan.id}
              plan={plan}
              referenceDate={referenceDate}
              coverLoading={index < EAGER_COVER_CARD_COUNT ? "eager" : "lazy"}
              isAuthenticated={isAuthenticated}
            />
          ))}
        </div>
      ) : hasActiveFilters ? (
        <Card
          variant="dashed"
          className="mt-6 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <Compass className="size-9 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 font-display text-[1.75rem] font-extrabold tracking-tight">
            No matching itineraries
          </h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Try a broader search.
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
          <h3 className="mt-4 font-display text-[1.75rem] font-extrabold tracking-tight">
            No shared itineraries yet
          </h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Shared plans will show up here.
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
      className={cn(
        "grid items-center gap-6 rounded-card-lg bg-surface-raised p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
      {...props}
    >
      <div className="max-w-3xl">
        <h2 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2.125rem]">
          Have an itinerary worth sharing?
        </h2>
        <p className="mt-2 max-w-2xl text-secondary-foreground">
          Publish the plan from any trip. Expenses, members and comments stay private.
        </p>
      </div>
      <Button asChild size="lg">
        <Link href={tripsHref}>
          Go to your trips
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
