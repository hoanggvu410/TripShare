import type { Metadata } from "next";
import { Map } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { CreateTripPromptCard, TripCard } from "@/components/trips/trip-directory";
import { Card } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { listTripsForUser } from "@/services/trip-service";

export const metadata: Metadata = {
  title: "Your Trips · TripShare",
  description: "Your private TripShare journeys.",
};

export default async function TripsPage() {
  const user = await requireCurrentUser();
  const trips = await listTripsForUser(user.id);
  const tones = ["primary", "coral", "yellow", "deep"] as const;
  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <header className="border-b border-border py-8 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Private workspace
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">Your Trips</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            Trips you create or join, ordered by their latest update.
          </p>
        </header>
        {trips.length ? (
          <section
            aria-label="Your trips"
            className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3"
          >
            {trips.map((trip, index) => (
              <TripCard
                key={trip.id}
                trip={trip}
                referenceDate={new Date().toISOString().slice(0, 10)}
                visualTone={tones[index % tones.length]}
              />
            ))}
            <CreateTripPromptCard createHref="/trips/new" />
          </section>
        ) : (
          <Card
            variant="dashed"
            className="mt-8 flex min-h-72 flex-col items-center justify-center text-center"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Map className="size-6" aria-hidden />
            </span>
            <h2 className="mt-4 text-xl font-bold">No trips yet</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              Create your first private trip to start planning together.
            </p>
            <div className="mt-5">
              <CreateTripPromptCard createHref="/trips/new" className="max-w-md" />
            </div>
          </Card>
        )}
      </PageContainer>
    </>
  );
}
