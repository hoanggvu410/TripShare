"use client";

import Link from "next/link";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { TripOverviewStyles } from "@/app/trips/[tripId]/_components/overview/trip-overview-styles";
import { Button } from "@/shared/ui/button";

export default function TripOverviewError({ reset }: { reset: () => void }) {
  return (
    <>
      <TripOverviewStyles />
      <GlobalNavbar />
      <main
        id="main-content"
        className="trip-overview mx-auto mt-3 mb-12 w-full max-w-[1360px] rounded-[32px] px-5 py-12 sm:w-[calc(100%-48px)] sm:px-7"
      >
        <section role="alert" className="mx-auto max-w-xl text-center">
          <h1 className="font-display text-2xl font-bold">Could not load the trip overview</h1>
          <p className="mt-3 text-sm text-[var(--ov-muted)]">
            Some trip information is unavailable. Please try again; no changes were made.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={reset}>Try again</Button>
            <Button asChild variant="secondary">
              <Link href="/trips">Back to trips</Link>
            </Button>
          </div>
        </section>
      </main>
    </>
  );
}
