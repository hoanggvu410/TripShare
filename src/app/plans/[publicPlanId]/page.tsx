import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { auth } from "@/auth";
import { PublicPlanDetail } from "@/modules/community/ui/detail/public-plan-detail";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { AppError } from "@/shared/http/errors";
import { getPublicPlan } from "@/modules/community/server";
import { resolveCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = {
  title: "Community itinerary · TripShare",
  description: "Explore an itinerary shared by the TripShare community.",
};

async function loadPublicPlan(publicPlanId: string) {
  try {
    return await getPublicPlan(publicPlanId);
  } catch (error) {
    if (error instanceof AppError && error.code === "PUBLIC_PLAN_NOT_FOUND") notFound();
    throw error;
  }
}

export default async function PublicPlanPage({
  params,
}: {
  params: Promise<{ publicPlanId: string }>;
}) {
  const [{ publicPlanId }, session] = await Promise.all([params, auth()]);
  const plan = await loadPublicPlan(publicPlanId);
  let user = null;
  try {
    user = await resolveCurrentUser();
  } catch {
    user = null;
  }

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
      <PageContainer as="main" className="pt-5 sm:pt-8">
        <PublicPlanDetail plan={plan} isAuthenticated={Boolean(session?.user?.id)} />
      </PageContainer>
    </>
  );
}
