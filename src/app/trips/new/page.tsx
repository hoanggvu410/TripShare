import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { isPlanDraftEnabled } from "@/shared/env/server";
import { CreateTripForm } from "@/modules/trips/ui/management/trip-form";
import { requireCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = { title: "New Trip · TripShare" };

export default async function NewTripPage() {
  const user = await requireCurrentUser();
  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <CreateTripForm planDraftEnabled={isPlanDraftEnabled()} />
      </PageContainer>
    </>
  );
}
