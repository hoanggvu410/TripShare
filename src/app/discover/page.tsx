import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import {
  buildDiscoverHref,
  DiscoverCreatorCallout,
  DiscoverFilterChips,
  DiscoverHero,
  hasActiveDiscoverFilters,
  LatestPlansSection,
  PublicPlanFilters,
} from "@/modules/community/ui/explore/discover";
import { AssistantLauncher } from "@/modules/community/ui/assistant/assistant-launcher";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import { AppError } from "@/shared/http/errors";
import { listDestinationSuggestions, listPublicPlans } from "@/modules/community/server";
import { resolveCurrentUser } from "@/modules/identity/session";
import { isPlanDraftEnabled } from "@/shared/env/server";

export const metadata: Metadata = {
  title: "Explore itineraries · TripShare",
  description: "Find itineraries shared by the TripShare community.",
};

type DiscoverSearchParams = Record<string, string | string[] | undefined>;

function displayedValue(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function InvalidQueryState() {
  return (
    <Card
      variant="dashed"
      className="mt-8 flex min-h-72 flex-col items-center justify-center text-center"
      role="alert"
    >
      <AlertCircle className="size-9 text-coral" aria-hidden="true" />
      <h2 className="mt-4 font-display text-xl font-semibold">Filters couldn&apos;t be applied</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        A filter is invalid or expired.
      </p>
      <Button asChild variant="secondary" className="mt-5">
        <Link href="/discover">Clear filters</Link>
      </Button>
    </Card>
  );
}

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<DiscoverSearchParams>;
}) {
  const raw = await searchParams;
  let user = null;
  try {
    user = await resolveCurrentUser();
  } catch {
    user = null;
  }
  const query = displayedValue(raw.q);
  const parsed = publicPlanListQuerySchema.safeParse({
    q: raw.q,
    destination: raw.destination,
    durationDays: raw.durationDays,
    cursor: raw.cursor,
    limit: raw.limit,
    sort: raw.sort,
    people: raw.people,
    spend: raw.spend,
  });
  const filters = parsed.success ? parsed.data : null;

  const suggestions = await listDestinationSuggestions();
  let result = null;
  let invalidQuery = filters === null;

  if (filters) {
    try {
      result = await listPublicPlans(filters);
    } catch (error) {
      if (error instanceof AppError && error.code === "INVALID_CURSOR") {
        invalidQuery = true;
      } else {
        throw error;
      }
    }
  }

  // Every Explore link keeps the applied filters (Wave I: also people and spend).
  const filterState = filters
    ? {
        query: filters.q ?? "",
        destination: filters.destination ?? "",
        durationDays: filters.durationDays?.toString() ?? "",
        people: filters.people,
        spend: filters.spend,
      }
    : null;
  const nextHref =
    result?.nextCursor && filterState && filters
      ? buildDiscoverHref({ ...filterState, sort: filters.sort, cursor: result.nextCursor })
      : undefined;
  const sortHrefs = filterState
    ? {
        newest: buildDiscoverHref(filterState),
        likes: buildDiscoverHref({ ...filterState, sort: "likes" as const }),
      }
    : undefined;

  return (
    <>
      <GlobalNavbar
        activeHref="/discover"
        profileHref="/profile"
        user={
          user
            ? { id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }
            : undefined
        }
      />
      <PageContainer as="main" className="pb-16">
        <DiscoverHero
          query={query}
          suggestions={suggestions}
          people={filters?.people}
          spend={filters?.spend}
          filters={
            filterState && filters ? (
              <DiscoverFilterChips {...filterState} sort={filters.sort} />
            ) : null
          }
          planDraftEnabled={isPlanDraftEnabled()}
          planDraftHref={
            user
              ? "/trips/new/draft"
              : `/login?callbackUrl=${encodeURIComponent("/trips/new/draft")}`
          }
        />
        {invalidQuery || !result || !filters ? (
          <InvalidQueryState />
        ) : (
          <>
            {filterState ? <PublicPlanFilters {...filterState} sort={filters.sort} /> : null}
            <LatestPlansSection
              plans={result.items}
              referenceDate={new Date().toISOString()}
              nextHref={nextHref}
              hasActiveFilters={filterState ? hasActiveDiscoverFilters(filterState) : false}
              peopleFilterActive={Boolean(filters.people)}
              budgetFilterActive={Boolean(filters.spend)}
              isAuthenticated={Boolean(user)}
              sort={filters.sort}
              sortHrefs={sortHrefs}
              className="mt-10"
            />
            <DiscoverCreatorCallout className="mt-12" />
          </>
        )}
      </PageContainer>
      {/* Wave C: the assistant is part of the AI features, so it follows the same switch. */}
      {isPlanDraftEnabled() ? (
        <AssistantLauncher
          signedIn={Boolean(user)}
          signInHref={`/login?callbackUrl=${encodeURIComponent("/discover")}`}
        />
      ) : null}
    </>
  );
}
