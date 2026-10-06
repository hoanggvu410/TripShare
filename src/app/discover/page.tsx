import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import {
  buildDiscoverHref,
  DiscoverCreatorCallout,
  DiscoverHero,
  LatestPlansSection,
  PublicPlanFilters,
} from "@/components/community/discover";
import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { publicPlanListQuerySchema } from "@/domain/public-plan/validation";
import { AppError } from "@/lib/http/errors";
import { listPublicPlans } from "@/services/public-plan-service";

export const metadata: Metadata = {
  title: "Discover public plans · TripShare",
  description: "Explore public travel plans shared by the TripShare community.",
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
      <h2 className="mt-4 text-xl font-bold">These filters could not be applied</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        The search URL contains an invalid or expired value. Reset the filters and try again.
      </p>
      <Button asChild variant="secondary" className="mt-5">
        <Link href="/discover">Reset filters</Link>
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
  const query = displayedValue(raw.q);
  const destination = displayedValue(raw.destination);
  const durationDays = displayedValue(raw.durationDays);
  const parsed = publicPlanListQuerySchema.safeParse({
    q: raw.q,
    destination: raw.destination,
    durationDays: raw.durationDays,
    cursor: raw.cursor,
    limit: raw.limit,
  });
  const filters = parsed.success ? parsed.data : null;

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

  const nextHref =
    result?.nextCursor && filters
      ? buildDiscoverHref({
          query: filters.q,
          destination: filters.destination,
          durationDays: filters.durationDays?.toString(),
          cursor: result.nextCursor,
        })
      : undefined;

  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="pb-16">
        <DiscoverHero query={query} destination={destination} durationDays={durationDays} />
        {invalidQuery || !result || !filters ? (
          <InvalidQueryState />
        ) : (
          <>
            <PublicPlanFilters
              query={filters.q ?? ""}
              destination={filters.destination ?? ""}
              durationDays={filters.durationDays?.toString() ?? ""}
            />
            <LatestPlansSection
              plans={result.items}
              referenceDate={new Date().toISOString()}
              nextHref={nextHref}
              className="mt-10"
            />
            <DiscoverCreatorCallout className="mt-12" />
          </>
        )}
      </PageContainer>
    </>
  );
}
