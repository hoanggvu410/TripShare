import type { Metadata } from "next";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { EmptyTrips, getTripTiming, TripRow } from "@/modules/trips/ui/directory/trip-directory";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripsForUser } from "@/modules/trips/server";

export const metadata: Metadata = {
  title: "My Trips · TripShare",
  description: "Trips you created or were invited to join.",
};

export default async function TripsPage() {
  const user = await requireCurrentUser();
  const trips = await listTripsForUser(user.id);
  const todayParts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(new Date());
  const today = Object.fromEntries(todayParts.map((part) => [part.type, part.value]));
  const referenceDate = `${today.year}-${today.month}-${today.day}`;
  const sections = [
    { key: "ongoing", label: "Ongoing" },
    { key: "upcoming", label: "Upcoming" },
    { key: "completed", label: "Completed" },
  ] as const;
  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        newTripHref={trips.length ? "/trips/new" : undefined}
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <header className="border-b border-border py-8 sm:py-12">
          <h1 className="font-display text-[clamp(2.75rem,5vw,4.5rem)] font-semibold leading-[1.12] tracking-[-0.035em]">
            My Trips
          </h1>
        </header>
        {trips.length ? (
          <div className="pb-8">
            {sections.map(({ key, label }) => {
              const group = trips.filter((trip) => getTripTiming(trip, referenceDate) === key);
              if (!group.length) return null;
              return (
                <section key={key} className="pt-8" aria-labelledby={`${key}-trips-title`}>
                  <h2 id={`${key}-trips-title`} className="mb-3 text-lg font-bold">
                    {label}{" "}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      {group.length}
                    </span>
                  </h2>
                  <ul className="rounded-card border border-border bg-surface px-2 sm:px-3">
                    {group.map((trip) => (
                      <TripRow key={trip.id} trip={trip} referenceDate={referenceDate} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : (
          <EmptyTrips createHref="/trips/new" />
        )}
      </PageContainer>
    </>
  );
}
