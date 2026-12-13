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
  Users,
  X,
} from "lucide-react";

import { formatCount, formatTimestamp } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";
import { Avatar } from "@/shared/ui/avatar";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { TripCover } from "@/shared/ui/trip-cover";
import { PlanCardMenu } from "@/modules/community/ui/explore/plan-card-menu";
import { FiltersMenu } from "@/modules/community/ui/explore/filters-menu";
import { SortMenu } from "@/modules/community/ui/explore/sort-menu";
import type {
  PublicPlanEngagementDto,
  PublicPlanListItemDto,
} from "@/modules/community/domain/dto";
import type { PublicPlanSort } from "@/modules/community/domain/engagement";
import {
  PEOPLE_FILTERS,
  SPEND_FILTERS,
  type PeopleFilter,
  type SpendFilter,
} from "@/modules/community/domain/spend";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { COUNT_NOUNS } from "@/modules/community/ui/messages";
import {
  formatCompactCount,
  peopleFilterDescription,
  peopleFilterLabel,
  groupSizeLabel,
  spendFilterLabel,
} from "@/modules/community/ui/spend-label";
import { SpendTierBadge } from "@/modules/community/ui/spend-tier-badge";
import { cn } from "@/shared/utils";

/** Diễn đạt thời gian đã đăng (hôm nay, vài ngày trước). */
function formatPublishedContext(publishedAt: string, referenceDate: string, locale: Locale) {
  const t = exploreMessages[locale].card;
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

  if (days === 0) return t.today;
  if (days === 1) return t.yesterday;
  if (days < 30) return t.daysAgo(days);

  // Same UTC calendar basis as the relative labels above.
  return formatTimestamp(locale, publishedAt, "date", "UTC");
}

export interface DiscoverHeroProps extends React.HTMLAttributes<HTMLElement> {
  query: string;
  /** Up to four destinations to search with one click (M9-F7 S1). */
  suggestions?: readonly string[];
  /** Wave A: "Plan with AI" under the search; the page passes the server flag. */
  planDraftEnabled?: boolean;
  /** Where "Plan with AI" leads; signed-out visitors go through sign-in first (plan 30 §4.4). */
  planDraftHref?: string;
  /** Wave I: the People and Budget filters stay applied when the visitor searches. */
  people?: PeopleFilter;
  spend?: SpendFilter;
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
}

/** Phần đầu trang Khám phá có ô tìm kiếm. */
export function DiscoverHero({
  query,
  suggestions = [],
  planDraftEnabled = false,
  planDraftHref = "/trips/new/draft",
  people,
  spend,
  locale = "en",
  className,
  ...props
}: DiscoverHeroProps) {
  const t = exploreMessages[locale].hero;
  return (
    /* Khối đầu trang Khám phá */
    <section className={cn("pb-10 pt-6 text-center sm:pb-12 sm:pt-14", className)} {...props}>
      <h1 className="mx-auto max-w-4xl font-display text-[3.375rem] font-extrabold leading-[0.92] tracking-[-0.045em] sm:text-[6.5rem]">
        {t.title}
      </h1>
      <p className="mt-3 text-[1.0625rem] text-secondary-foreground">{t.lead}</p>

      {/* Form tìm kiếm plan */}
      <form
        action="/discover"
        role="search"
        className="mx-auto mt-8 flex max-w-170 items-center gap-2 rounded-full bg-surface p-1.5 shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] focus-within:ring-2 focus-within:ring-ring"
      >
        {people ? <input type="hidden" name="people" value={people} /> : null}
        {spend ? <input type="hidden" name="spend" value={spend} /> : null}
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t.searchLabel}</span>
          <Search
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          {/* Ô nhập từ khóa tìm kiếm */}
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder={t.searchPlaceholder}
            className="h-12 w-full rounded-full bg-transparent pl-12 pr-3 text-[1.0625rem] outline-none placeholder:text-muted-foreground"
          />
        </label>
        {/* Nút Tìm kiếm */}
        <Button type="submit" size="lg" className="shrink-0 rounded-full px-6">
          {t.search}
        </Button>
      </form>

      {suggestions.length ? (
        <ul
          className="mx-auto mt-4.5 flex max-w-2xl flex-wrap justify-center gap-2"
          aria-label={t.suggestions}
        >
          {suggestions.map((destination) => (
            <li key={destination}>
              {/* Nút điểm đến gợi ý */}
              <Link
                href={buildDiscoverHref({ query: destination, people, spend })}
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
          {t.noPlan}
          {/* Link Lập kế hoạch bằng AI */}
          <Link href={planDraftHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Sparkles aria-hidden="true" />
            {t.planWithAi}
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
  /** Wave I: group-size filter (I-D4). */
  people?: PeopleFilter;
  /** Wave I: spend-tier filter (I-D1). */
  spend?: SpendFilter;
  /** Only "likes" is written; "newest" is the default and stays out of URLs. */
  sort?: PublicPlanSort;
  cursor?: string;
}

/** Tạo URL trang Khám phá theo bộ lọc. */
export function buildDiscoverHref({
  query,
  destination,
  durationDays,
  people,
  spend,
  sort,
  cursor,
}: DiscoverHrefInput = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (destination) params.set("destination", destination);
  if (durationDays) params.set("durationDays", durationDays);
  if (people) params.set("people", people);
  if (spend) params.set("spend", spend);
  if (sort === "likes") params.set("sort", "likes");
  if (cursor) params.set("cursor", cursor);
  const serialized = params.toString();
  return serialized ? `/discover?${serialized}` : "/discover";
}

/** The filters currently applied on Explore; every Explore link is built from these. */
interface DiscoverFilterState {
  query: string;
  destination: string;
  durationDays: string;
  people?: PeopleFilter;
  spend?: SpendFilter;
  sort?: PublicPlanSort;
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
}

export type DiscoverFilterMenuProps = DiscoverFilterState & { className?: string };

/**
 * Wave J (X1, replaces the Wave I chip rows): the "Filters" button beside the sort menu. Its panel
 * offers People and Budget; every option is a link that keeps the other filters and the sort and
 * drops the cursor, so the list starts again from the top.
 */
/** Menu bộ lọc của trang Khám phá. */
export function DiscoverFilterMenu({
  query,
  destination,
  durationDays,
  people,
  spend,
  sort,
  locale = "en",
  className,
}: DiscoverFilterMenuProps) {
  const base = { query, destination, durationDays, people, spend, sort };
  const t = exploreMessages[locale].filters;
  const activeCount = (people ? 1 : 0) + (spend ? 1 : 0);
  return (
    /* Menu Bộ lọc */
    <FiltersMenu
      className={className}
      activeCount={activeCount}
      clearHref={buildDiscoverHref({ ...base, people: undefined, spend: undefined })}
      labels={{
        button: t.menuButton,
        buttonActive: t.menuButtonActive(activeCount),
        menu: t.menu,
        clear: t.clear,
      }}
      groups={[
        {
          id: "people",
          label: t.people,
          options: [
            {
              value: null,
              label: t.any,
              name: t.anyGroupSize,
              href: buildDiscoverHref({ ...base, people: undefined }),
              selected: !people,
            },
            ...PEOPLE_FILTERS.map((value) => ({
              value,
              label: peopleFilterLabel(value, locale),
              name: value === "1" ? undefined : peopleFilterDescription(value, locale),
              href: buildDiscoverHref({ ...base, people: value }),
              selected: people === value,
            })),
          ],
        },
        {
          id: "budget",
          label: t.budget,
          note: t.budgetUnit,
          options: [
            {
              value: null,
              label: t.any,
              name: t.anyBudget,
              href: buildDiscoverHref({ ...base, spend: undefined }),
              selected: !spend,
            },
            ...SPEND_FILTERS.map((value) => ({
              value,
              label: spendFilterLabel(value, locale),
              hint: t.budgetRanges[value],
              name: `${spendFilterLabel(value, locale)} (${t.budgetRanges[value]})`,
              href: buildDiscoverHref({ ...base, spend: value }),
              selected: spend === value,
            })),
          ],
        },
      ]}
    />
  );
}

/** True when anything narrows the list: search, destination, duration, people or budget. */
/** Kiểm tra đang có bộ lọc nào không. */
export function hasActiveDiscoverFilters(filters: Omit<DiscoverFilterState, "sort">) {
  return Boolean(
    filters.query || filters.destination || filters.durationDays || filters.people || filters.spend,
  );
}

export type PublicPlanFiltersProps = React.HTMLAttributes<HTMLElement> & DiscoverFilterState;

/** Các bộ lọc đang áp dụng và nút bỏ lọc. */
export function PublicPlanFilters({
  query,
  destination,
  durationDays,
  people,
  spend,
  sort,
  locale = "en",
  className,
  ...props
}: PublicPlanFiltersProps) {
  const base = { query, destination, durationDays, people, spend, sort };
  if (!hasActiveDiscoverFilters(base)) return null;
  const t = exploreMessages[locale].filters;

  return (
    /* Khối các bộ lọc đang áp dụng */
    <section className={className} aria-label={t.active} {...props}>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-center gap-2">
          {destination ? (
            /* Nút bỏ lọc điểm đến */
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ ...base, destination: undefined })}
                aria-label={t.removeDestination(destination)}
              >
                {destination}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {durationDays ? (
            /* Nút bỏ lọc số ngày */
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ ...base, durationDays: undefined })}
                aria-label={t.removeDuration(durationDays)}
              >
                {t.duration(durationDays)}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {people ? (
            /* Nút bỏ lọc số người */
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ ...base, people: undefined })}
                aria-label={t.removePeople(peopleFilterDescription(people, locale))}
              >
                {peopleFilterDescription(people, locale)}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {spend ? (
            /* Nút bỏ lọc chi phí */
            <Button asChild size="sm" variant="secondary">
              <Link
                href={buildDiscoverHref({ ...base, spend: undefined })}
                aria-label={t.removeBudget(spendFilterLabel(spend, locale))}
              >
                {spendFilterLabel(spend, locale)}
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {/* Nút Xóa tất cả bộ lọc */}
          <Button asChild size="sm" variant="ghost">
            <Link href={buildDiscoverHref({ sort })}>{t.clear}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Một số liệu trên thẻ plan. */
function CardStat({
  icon,
  count,
  noun,
  locale,
}: {
  icon: React.ReactNode;
  count: number;
  noun: keyof typeof COUNT_NOUNS;
  locale: Locale;
}) {
  return (
    <li className="inline-flex items-center gap-1">
      {icon}
      <span className="sr-only">{formatCount(locale, count, COUNT_NOUNS[noun])}</span>
      <span aria-hidden="true" className="tabular-nums">
        {formatCompactCount(count, locale)}
      </span>
    </li>
  );
}

/** Số liệu tương tác trên thẻ plan. */
function CardEngagement({
  engagement,
  locale,
}: {
  engagement: PublicPlanEngagementDto;
  locale: Locale;
}) {
  return (
    <ul
      aria-label={exploreMessages[locale].card.engagement}
      className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 px-1.5 text-[0.8125rem] text-muted-foreground"
    >
      <CardStat
        icon={<Heart aria-hidden="true" className="size-3.5" />}
        count={engagement.likeCount}
        noun="like"
        locale={locale}
      />
      <CardStat
        icon={<MessageCircle aria-hidden="true" className="size-3.5" />}
        count={engagement.commentCount}
        noun="comment"
        locale={locale}
      />
      <CardStat
        icon={<Eye aria-hidden="true" className="size-3.5" />}
        count={engagement.viewCount}
        noun="view"
        locale={locale}
      />
      <CardStat
        icon={<Copy aria-hidden="true" className="size-3.5" />}
        count={engagement.cloneCount}
        noun="clone"
        locale={locale}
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
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
}

/** Cards in the first rendered row (up to four columns) load their cover eagerly. */
export const EAGER_COVER_CARD_COUNT = 4;

/** Thẻ plan công khai trong danh sách. */
export function PublicPlanCard({
  plan,
  referenceDate,
  coverLoading = "lazy",
  isAuthenticated = false,
  locale = "en",
  className,
  ...props
}: PublicPlanCardProps) {
  const sharedLabel = formatPublishedContext(plan.publishedAt, referenceDate, locale);
  const groupSize = plan.groupSize !== null && plan.groupSize > 0 ? plan.groupSize : null;
  const tier = plan.spend?.tier ?? null;
  return (
    /* Thẻ một plan công khai */
    <article
      className={cn(
        "group relative flex h-full flex-col rounded-[1.375rem] bg-surface p-3 pb-4.5 shadow-[inset_0_0_0_1px_var(--border)] transition-[box-shadow,transform] duration-200 hover:-translate-y-0.75 hover:shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-card)] motion-reduce:transform-none",
        className,
      )}
      {...props}
    >
      {/* M9-F7 C2: travel-guide card. The title link covers the card; the menu sits above it. */}
      <div className="relative overflow-hidden rounded-control">
        <div className="transition-[transform,filter] duration-300 ease-out group-hover:scale-[1.04] group-hover:brightness-95 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <TripCover
            coverKey={plan.coverKey}
            photo={plan.coverPhoto}
            destination={plan.destination}
            size={800}
            loading={coverLoading}
            sizes="(min-width: 1280px) 25rem, (min-width: 640px) 50vw, 100vw"
            className="aspect-video w-full"
          />
        </div>
        <span className="absolute bottom-2.5 left-2.5 z-10 rounded-[0.625rem] bg-surface px-2.5 py-1 font-condensed text-lg font-extrabold leading-tight">
          {exploreMessages[locale].card.duration(plan.durationDays)}
        </span>
        {/* Menu ba chấm trên thẻ plan */}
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
        {/* Link mở chi tiết plan */}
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
      {/* The card shows only the tier; the figures are on the plan page. */}
      {groupSize !== null || tier ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1.5">
          {groupSize !== null ? (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-secondary-foreground">
              <Users aria-hidden="true" className="size-4 shrink-0 text-stamp" />
              {groupSizeLabel(groupSize, locale)}
            </p>
          ) : null}
          {tier ? <SpendTierBadge tier={tier} locale={locale} className="ml-auto" /> : null}
        </div>
      ) : null}
      <CardEngagement engagement={plan.engagement} locale={locale} />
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
  /** True when a search, destination, duration, people or budget filter is applied. */
  hasActiveFilters?: boolean;
  /** Wave I: People or Budget filter applied; the empty state explains plans without data. */
  peopleFilterActive?: boolean;
  budgetFilterActive?: boolean;
  isAuthenticated?: boolean;
  /** Current ordering (Wave B); "newest" when omitted. */
  sort?: PublicPlanSort;
  /** Links for the two orderings, built from the current filters without a cursor. */
  sortHrefs?: Record<PublicPlanSort, string>;
  /** Wave J: the "Filters" button (`DiscoverFilterMenu`), shown beside the sort menu. */
  filtersMenu?: React.ReactNode;
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
}

/** Danh sách plan mới nhất kèm phân trang. */
export function LatestPlansSection({
  plans,
  referenceDate,
  nextHref,
  hasActiveFilters = false,
  peopleFilterActive = false,
  budgetFilterActive = false,
  isAuthenticated = false,
  sort = "newest",
  sortHrefs,
  filtersMenu,
  locale = "en",
  className,
  ...props
}: LatestPlansSectionProps) {
  const t = exploreMessages[locale].list;
  return (
    /* Khối danh sách plan */
    <section
      id="latest-plans"
      className={className}
      aria-labelledby="latest-plans-heading"
      {...props}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2
          id="latest-plans-heading"
          className="w-full font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:w-auto sm:min-w-0 sm:text-[2rem]"
        >
          {sort === "likes" ? t.mostLiked : t.community}
        </h2>
        {filtersMenu || sortHrefs ? (
          <div className="flex items-center gap-2">
            {filtersMenu}
            {sortHrefs ? <SortMenu sort={sort} hrefs={sortHrefs} /> : null}
          </div>
        ) : null}
      </div>

      {plans.length > 0 ? (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {plans.map((plan, index) => (
            /* Thẻ plan */
            <PublicPlanCard
              key={plan.id}
              plan={plan}
              referenceDate={referenceDate}
              coverLoading={index < EAGER_COVER_CARD_COUNT ? "eager" : "lazy"}
              isAuthenticated={isAuthenticated}
              locale={locale}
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
            {t.noMatchTitle}
          </h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {peopleFilterActive || budgetFilterActive ? t.noMatchFiltered : t.noMatchSearch}
            {budgetFilterActive ? t.noBudgetNote : null}
          </p>
          {/* Nút Xóa bộ lọc */}
          <Button asChild variant="secondary" className="mt-5">
            <Link href="/discover">{exploreMessages[locale].filters.clear}</Link>
          </Button>
        </Card>
      ) : (
        <Card
          variant="dashed"
          className="mt-6 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <Compass className="size-9 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 font-display text-[1.75rem] font-extrabold tracking-tight">
            {t.emptyTitle}
          </h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{t.emptyBody}</p>
        </Card>
      )}
      {nextHref ? (
        <div className="mt-8 flex justify-center">
          {/* Nút xem thêm plan */}
          <Button asChild variant="secondary" size="lg">
            <Link href={nextHref}>
              {t.more}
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
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
}

/** Lời mời người dùng chia sẻ chuyến đi của mình. */
export function DiscoverCreatorCallout({
  tripsHref = "/trips",
  locale = "en",
  className,
  ...props
}: DiscoverCreatorCalloutProps) {
  const t = exploreMessages[locale].callout;
  return (
    /* Khối mời chia sẻ chuyến đi */
    <section
      className={cn(
        "grid items-center gap-6 rounded-card-lg bg-surface-raised p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
      {...props}
    >
      <div className="max-w-3xl">
        <h2 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2.125rem]">
          {t.title}
        </h2>
        <p className="mt-2 max-w-2xl text-secondary-foreground">{t.body}</p>
      </div>
      {/* Nút đi tới chuyến đi của tôi */}
      {/* Dark: the blue fill is 1.78:1 against surface-raised; the ring is 4.1:1 (plan 40 K1.7). */}
      <Button
        asChild
        size="lg"
        className="ring-1 ring-[color:light-dark(transparent,rgb(255_255_255/0.5))]"
      >
        <Link href={tripsHref}>
          {t.action}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
