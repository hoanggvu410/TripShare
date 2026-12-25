import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, Route, Users } from "lucide-react";

import { detailMessages } from "@/modules/community/ui/detail/messages";
import { PlanSnapshotView } from "@/modules/community/ui/detail/plan-snapshot-view";
import { LocalTime } from "@/shared/format/local-time";
import type { Locale } from "@/shared/i18n/locales";
import { Avatar } from "@/shared/ui/avatar";
import { TripCover } from "@/shared/ui/trip-cover";
import { getCover } from "@/shared/covers/catalog";
import { PhotoStack } from "@/shared/ui/photo-stack";
import type { PublicCommentListDto, PublicPlanDetailDto } from "@/modules/community/domain/dto";
import type { AuthorPlanDto } from "@/modules/community/server";
import { ViewTracker } from "@/modules/community/ui/engagement/view-tracker";
import { SpendSummary } from "@/modules/community/ui/detail/spend-summary";
import {
  PublicPlanViewerProvider,
  ViewerClonePlanDialog,
  ViewerCommentsSection,
  ViewerEngagementStats,
  ViewerLikeButton,
  ViewerReportPlan,
  ViewerSaveButton,
} from "@/modules/community/ui/detail/public-plan-viewer";

// Kept here for existing callers and tests; the component lives with the shared snapshot view.
export { TripNotes } from "@/modules/community/ui/detail/plan-snapshot-view";

export interface PublicPlanDetailProps {
  plan: PublicPlanDetailDto;
  isAuthenticated: boolean;
  /** First page of comments, loaded on the server (Wave B). */
  comments: PublicCommentListDto;
  /** null for signed-out viewers. */
  viewer: { name: string } | null;
  /**
   * Plan 36 G2: the page is static and rendered for a signed-out visitor; the browser works out
   * who is viewing and loads their own like and comment rights.
   */
  resolveViewerInBrowser?: boolean;
  /** Wave J: the page passes its `[lang]`; English when omitted. */
  locale?: Locale;
  /** Plan 41 L11: other public plans of the same author. */
  moreByAuthor?: AuthorPlanDto[];
}

/** Khối thông tin tác giả đã đăng plan. */
function PublishedBy({ plan, locale }: Pick<PublicPlanDetailProps, "plan"> & { locale: Locale }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2.5">
        <Avatar name={plan.author.name} size="default" aria-hidden="true" />
        <div>
          <p className="font-bold">{plan.author.name}</p>
          <p className="text-[0.8125rem] text-muted-foreground">
            {detailMessages[locale].published} <LocalTime value={plan.publishedAt} />
          </p>
        </div>
      </div>
    </div>
  );
}

/** Trang chi tiết plan công khai. */
export function PublicPlanDetail({
  plan,
  isAuthenticated,
  comments,
  viewer,
  resolveViewerInBrowser = false,
  locale = "en",
  moreByAuthor = [],
}: PublicPlanDetailProps) {
  const t = detailMessages[locale];
  const cover = getCover(plan.coverKey);
  const signInHref = `/login?callbackUrl=${encodeURIComponent(`/plans/${encodeURIComponent(plan.id)}`)}`;
  const stopCount = plan.snapshot.days.reduce((total, day) => total + day.items.length, 0);
  const factClass =
    "inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold";

  const article = (
    /* Trang chi tiết plan */
    <article className="pb-16">
      <ViewTracker publicPlanId={plan.id} />
      {/* Link quay lại Khám phá */}
      <Link
        href="/discover"
        className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-control text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t.backToExplore}
      </Link>
      {/* Phần đầu: tên plan và thông tin chung */}
      <header className="grid items-center gap-8 pb-10 pt-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:pb-14">
        <div className="min-w-0">
          <h1 className="wrap-break-word font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[4.5rem]">
            {plan.title}
          </h1>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label={t.facts}>
            <li className={factClass}>
              <MapPin aria-hidden="true" className="size-3.5 text-stamp" />
              {plan.destination}
            </li>
            <li className={factClass}>
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {t.days(plan.durationDays)}
            </li>
            <li className={factClass}>
              <Route aria-hidden="true" className="size-3.5" />
              {t.stops(stopCount)}
            </li>
            {/* Wave I (plan 38 §4.3): group size is always public; spend only when the owner chose
                "Show total cost" and the Trip had expenses. */}
            {plan.groupSize !== null && plan.groupSize > 0 ? (
              <li className={factClass}>
                <Users aria-hidden="true" className="size-3.5" />
                {plan.groupSize === 1 ? t.soloTrip : t.groupOf(plan.groupSize)}
              </li>
            ) : null}
          </ul>
          {plan.description ? (
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-secondary-foreground">
              {plan.description}
            </p>
          ) : null}
          {plan.spend ? <SpendSummary spend={plan.spend} locale={locale} /> : null}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* Nút Dùng plan này (sao chép) */}
            <ViewerClonePlanDialog
              publicPlanId={plan.id}
              title={plan.title}
              destination={plan.destination}
              durationDays={plan.durationDays}
              isAuthenticated={isAuthenticated}
            />
            {/* Nút Thích */}
            <ViewerLikeButton
              publicPlanId={plan.id}
              initialLiked={plan.likedByMe}
              initialCount={plan.engagement.likeCount}
              signInHref={signInHref}
            />
            {/* Nút Lưu plan để dùng sau */}
            <ViewerSaveButton
              publicPlanId={plan.id}
              signInHref={signInHref}
              isAuthenticated={isAuthenticated}
            />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <ViewerEngagementStats engagement={plan.engagement} />
            {/* Nút báo cáo plan */}
            <ViewerReportPlan
              publicPlanId={plan.id}
              photos={plan.photos}
              isAuthenticated={isAuthenticated}
            />
          </div>
          <div className="mt-7 border-t border-border pt-5">
            <PublishedBy plan={plan} locale={locale} />
          </div>
        </div>
        {/* Wave D: the traveler's photos as a pile of prints; the first is the cover. Without
            photos, M9-F5: a postcard only when the plan has a catalog cover; without one the
            header stays text only. A missing photo file falls back to the marble in the frame. */}
        {plan.photos.length > 0 ? (
          /* Chồng ảnh của plan */
          <PhotoStack
            photos={plan.photos}
            label={t.photosOf(plan.title)}
            destination={plan.destination}
            size="hero"
            loading="eager"
            className="order-first px-1 pb-2 lg:order-none lg:rotate-2"
          />
        ) : cover ? (
          <figure className="order-first bg-surface p-3.5 pb-4 shadow-card lg:order-none lg:rotate-2">
            <TripCover
              coverKey={plan.coverKey}
              destination={plan.destination}
              size={1600}
              describe
              loading="eager"
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="aspect-[4/3] w-full"
            />
            <figcaption className="mt-2.5 text-[0.8125rem] text-muted-foreground">
              {cover.label}
            </figcaption>
          </figure>
        ) : null}
      </header>

      <PlanSnapshotView snapshot={plan.snapshot} locale={locale} />

      {moreByAuthor.length > 0 ? (
        /* Các plan khác của cùng tác giả */
        <section aria-labelledby="more-by-author-heading" className="mt-12">
          <h2
            id="more-by-author-heading"
            className="font-display text-2xl font-extrabold tracking-[-0.02em]"
          >
            {t.moreByAuthor(plan.author.name)}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {moreByAuthor.map((other) => (
              <li key={other.id}>
                {/* Link sang một plan khác của tác giả */}
                <Link
                  href={`/plans/${encodeURIComponent(other.id)}`}
                  className="block h-full rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--border)] outline-none hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="block font-bold">{other.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {other.destination} · {t.days(other.durationDays)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Khối bình luận */}
      <ViewerCommentsSection
        publicPlanId={plan.id}
        initialPage={comments}
        initialCount={plan.engagement.commentCount}
        viewer={viewer}
        signInHref={signInHref}
      />
    </article>
  );
  return resolveViewerInBrowser ? (
    <PublicPlanViewerProvider publicPlanId={plan.id}>{article}</PublicPlanViewerProvider>
  ) : (
    article
  );
}
