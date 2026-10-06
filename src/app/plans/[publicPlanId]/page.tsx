import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicPlanDetail } from "@/components/community/public-plan-detail";
import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { AppError } from "@/lib/http/errors";
import { getPublicPlan } from "@/services/public-plan-service";

export const metadata: Metadata = {
  title: "Public Plan · TripShare",
  description: "Explore a community-published TripShare itinerary.",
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
  const { publicPlanId } = await params;
  const plan = await loadPublicPlan(publicPlanId);

  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="pt-5 sm:pt-8">
        <PublicPlanDetail plan={plan} />
      </PageContainer>
    </>
  );
}
