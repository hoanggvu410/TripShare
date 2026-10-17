import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { CreateTripForm } from "@/app/trips/[tripId]/_components/management/trip-form";
import { requireCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = { title: "New Trip · TripShare" };

export default async function NewTripPage() {
  const user = await requireCurrentUser();
  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <header className="py-8 text-center sm:py-12">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            PLAN TOGETHER, GO TOGETHER
          </p>
          <h1 className="font-editorial mt-3 text-4xl">Create a new trip</h1>
          <p className="mx-auto mt-3 max-w-xl text-secondary-foreground">
            Choose a destination and dates, then invite your group to plan together.
          </p>
        </header>
        <CreateTripForm />
      </PageContainer>
    </>
  );
}
