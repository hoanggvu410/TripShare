import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, Route } from "lucide-react";

import { PlanSnapshotView } from "@/modules/community/ui/detail/plan-snapshot-view";
import { LocalTime } from "@/shared/format/local-time";
import { Avatar } from "@/shared/ui/avatar";
import { TripCover } from "@/shared/ui/trip-cover";
import { getCover } from "@/shared/covers/catalog";
import { PhotoStack } from "@/shared/ui/photo-stack";
import type { PublicCommentListDto, PublicPlanDetailDto } from "@/modules/community/domain/dto";
import { ViewTracker } from "@/modules/community/ui/engagement/view-tracker";
import {
  PublicPlanViewerProvider,
  ViewerClonePlanDialog,
  ViewerCommentsSection,
  ViewerEngagementStats,
  ViewerLikeButton,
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
}

function PublishedBy({ plan }: Pick<PublicPlanDetailProps, "plan">) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2.5">
        <Avatar name={plan.author.name} size="default" aria-hidden="true" />
        <div>
          <p className="font-bold">{plan.author.name}</p>
          <p className="text-[0.8125rem] text-muted-foreground">
            Published <LocalTime value={plan.publishedAt} />
          </p>
        </div>
      </div>
    </div>
  );
}

export function PublicPlanDetail({
  plan,
  isAuthenticated,
  comments,
  viewer,
  resolveViewerInBrowser = false,
}: PublicPlanDetailProps) {
  const cover = getCover(plan.coverKey);
  const signInHref = `/login?callbackUrl=${encodeURIComponent(`/plans/${encodeURIComponent(plan.id)}`)}`;
  const stopCount = plan.snapshot.days.reduce((total, day) => total + day.items.length, 0);

  const article = (
    <article className="pb-16">
      <ViewTracker publicPlanId={plan.id} />
      <Link
        href="/discover"
        className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-control text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to Explore
      </Link>
      <header className="grid items-center gap-8 pb-10 pt-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:pb-14">
        <div className="min-w-0">
          <h1 className="break-words font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[4.5rem]">
            {plan.title}
          </h1>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Itinerary facts">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <MapPin aria-hidden="true" className="size-3.5 text-stamp" />
              {plan.destination}
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {plan.durationDays} {plan.durationDays === 1 ? "day" : "days"}
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3.5 py-1.5 text-sm font-bold">
              <Route aria-hidden="true" className="size-3.5" />
              {stopCount} {stopCount === 1 ? "stop" : "stops"}
            </li>
          </ul>
          {plan.description ? (
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-secondary-foreground">
              {plan.description}
            </p>
          ) : null}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <ViewerClonePlanDialog
              publicPlanId={plan.id}
              title={plan.title}
              destination={plan.destination}
              durationDays={plan.durationDays}
              isAuthenticated={isAuthenticated}
            />
            <ViewerLikeButton
              publicPlanId={plan.id}
              initialLiked={plan.likedByMe}
              initialCount={plan.engagement.likeCount}
              signInHref={signInHref}
            />
          </div>
          <div className="mt-5">
            <ViewerEngagementStats engagement={plan.engagement} />
          </div>
          <div className="mt-7 border-t border-border pt-5">
            <PublishedBy plan={plan} />
          </div>
        </div>
        {/* Wave D: the traveler's photos as a pile of prints; the first is the cover. Without
            photos, M9-F5: a postcard only when the plan has a catalog cover; without one the
            header stays text only. A missing photo file falls back to the marble in the frame. */}
        {plan.photos.length > 0 ? (
          <PhotoStack
            photos={plan.photos}
            label={`Photos of ${plan.title}`}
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

      <PlanSnapshotView snapshot={plan.snapshot} />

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
