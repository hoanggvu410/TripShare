import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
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
      <PageContainer as="main" className="pb-16">
        <header className="py-8 text-center sm:py-12">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            PLAN TOGETHER, GO TOGETHER
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.2]">
            Create a new trip
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-secondary-foreground">
            Choose a destination and dates, then invite your group to plan together.
          </p>
        </header>
        <CreateTripForm />
      </PageContainer>
    </>
  );
}
