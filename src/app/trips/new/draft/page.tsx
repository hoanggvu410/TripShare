import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { isPlanDraftEnabled } from "@/shared/env/server";
import { PlanDraftWorkspace } from "@/modules/community/ui/draft/plan-draft-workspace";
import { requireCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = { title: "Plan with AI · TripShare" };

/** AI-01: draft a trip with AI (plan 29 §6.4). Without an AI key the route does not exist. */
export default async function PlanDraftPage() {
  // The session read comes first: it makes the route dynamic, so the flag is read per request
  // and never frozen into a build-time prerender.
  const user = await requireCurrentUser();
  if (!isPlanDraftEnabled()) notFound();

  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <PlanDraftWorkspace />
      </PageContainer>
    </>
  );
}
