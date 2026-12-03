import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import {
  buildDiscoverHref,
  DiscoverCreatorCallout,
  DiscoverFilterMenu,
  DiscoverHero,
  hasActiveDiscoverFilters,
  LatestPlansSection,
  PublicPlanFilters,
} from "@/modules/community/ui/explore/discover";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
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
import { toLocale, type Locale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Khám phá theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const t = exploreMessages[toLocale((await params).lang)];
  return { title: t.metaTitle, description: t.metaDescription };
}

type DiscoverSearchParams = Record<string, string | string[] | undefined>;

/** Lấy giá trị chuỗi của một tham số để hiện lại trong bộ lọc. */
function displayedValue(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

/** Thông báo khi tham số lọc trên URL không hợp lệ. */
function InvalidQueryState({ locale }: { locale: Locale }) {
  const t = exploreMessages[locale].filters;
  return (
    <Card
      variant="dashed"
      className="mt-8 flex min-h-72 flex-col items-center justify-center text-center"
      role="alert"
    >
      <AlertCircle className="size-9 text-coral" aria-hidden="true" />
      <h2 className="mt-4 font-display text-xl font-semibold">{t.invalidTitle}</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{t.invalidBody}</p>
      {/* Nút Xóa bộ lọc */}
      <Button asChild variant="secondary" className="mt-5">
        <Link href="/discover">{t.clear}</Link>
      </Button>
    </Card>
  );
}

// Typed by hand: CI runs `tsc` before `next build` generates PageProps.
/** Trang Khám phá: đọc bộ lọc, lấy danh sách plan công khai và hiển thị. */
export default async function DiscoverPage({
  params,
  searchParams,
}: LangParams & {
  searchParams: Promise<DiscoverSearchParams>;
}) {
  const locale = toLocale((await params).lang);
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
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/discover"
        profileHref="/profile"
        user={
          user
            ? {
                id: user.id,
                name: user.name ?? exploreMessages[locale].fallbackUserName,
                avatarUrl: user.image ?? undefined,
              }
            : undefined
        }
      />
      <PageContainer as="main" className="pb-16">
        <DiscoverHero
          query={query}
          suggestions={suggestions}
          people={filters?.people}
          spend={filters?.spend}
          locale={locale}
          planDraftEnabled={isPlanDraftEnabled()}
          planDraftHref={
            user
              ? "/trips/new/draft"
              : `/login?callbackUrl=${encodeURIComponent("/trips/new/draft")}`
          }
        />
        {invalidQuery || !result || !filters ? (
          <InvalidQueryState locale={locale} />
        ) : (
          <>
            {filterState ? (
              /* Các bộ lọc đang áp dụng */
              <PublicPlanFilters {...filterState} sort={filters.sort} locale={locale} />
            ) : null}
            {/* Danh sách plan công khai */}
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
              filtersMenu={
                filterState ? (
                  /* Menu Bộ lọc */
                  <DiscoverFilterMenu {...filterState} sort={filters.sort} locale={locale} />
                ) : undefined
              }
              locale={locale}
              className="mt-10"
            />
            <DiscoverCreatorCallout locale={locale} className="mt-12" />
          </>
        )}
      </PageContainer>
      {/* Wave C: the assistant is part of the AI features, so it follows the same switch. */}
      {isPlanDraftEnabled() ? (
        /* Nút mở trợ lý AI */
        <AssistantLauncher
          signedIn={Boolean(user)}
          signInHref={`/login?callbackUrl=${encodeURIComponent("/discover")}`}
        />
      ) : null}
    </>
  );
}
