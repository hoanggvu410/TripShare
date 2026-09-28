import type { Metadata } from "next";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { CreateTripForm } from "@/components/trips/trip-form";
import { requireCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Create Trip · TripShare" };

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
        <header className="py-8 text-center sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            New private workspace
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight">Create a Trip</h1>
          <p className="mt-3 text-muted-foreground">
            Set the destination and calendar dates. You can invite companions afterward.
          </p>
        </header>
        <CreateTripForm />
      </PageContainer>
    </>
  );
}
