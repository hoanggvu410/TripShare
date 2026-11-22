import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PUBLIC_COMMENT_PAGE_SIZE } from "@/modules/community/domain/engagement";
import { PublicPlanDetail } from "@/modules/community/ui/detail/public-plan-detail";
import { StaticPageNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { AppError } from "@/shared/http/errors";
import { getPublicPlan, listPublicPlanComments } from "@/modules/community/server";

export const metadata: Metadata = {
  title: "Community itinerary · TripShare",
  description: "Explore an itinerary shared by the TripShare community.",
};

// Plan 36 G2, G-D6: a static page per public plan, rendered on its first visit and kept on the
// CDN. It is refreshed at most an hour later, and at once when the plan is published again,
// unpublished or its photos change (revalidatePublicPlanPage). The HTML is what a signed-out
// visitor sees: no session is read here, and the browser loads the viewer's own state.
export const revalidate = 3600;

export function generateStaticParams(): Array<{ publicPlanId: string }> {
  return [];
}

export default async function PublicPlanPage({
  params,
}: {
  params: Promise<{ publicPlanId: string }>;
}) {
  const { publicPlanId } = await params;
  let loaded;
  try {
    loaded = await Promise.all([
      getPublicPlan(publicPlanId, null),
      listPublicPlanComments(publicPlanId, { limit: PUBLIC_COMMENT_PAGE_SIZE }, null),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "PUBLIC_PLAN_NOT_FOUND") notFound();
    throw error;
  }
  const [plan, comments] = loaded;

  return (
    <>
      <StaticPageNavbar activeHref="/discover" profileHref="/profile" />
      <PageContainer as="main" className="pt-5 sm:pt-8">
        <PublicPlanDetail
          plan={plan}
          isAuthenticated={false}
          comments={comments}
          viewer={null}
          resolveViewerInBrowser
        />
      </PageContainer>
    </>
  );
}
