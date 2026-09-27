import type { Metadata } from "next";
import { Map } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Your Trips · TripShare",
  description: "Your private TripShare journeys.",
};

export default async function TripsPage() {
  const user = await requireCurrentUser();
  const displayName = user.name ?? "Traveler";

  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{ name: displayName, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <header className="border-b border-border py-8 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Private workspace
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">Your Trips</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            Trips you create or join will appear here.
          </p>
        </header>

        <Card
          variant="dashed"
          className="mt-8 flex min-h-72 flex-col items-center justify-center text-center"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Map className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-xl font-bold">No trips yet</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            When you create or join a trip, it will appear in this private workspace.
          </p>
        </Card>
      </PageContainer>
    </>
  );
}
