"use client";

import Link from "next/link";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { Button } from "@/shared/ui/button";

export default function TripOverviewError({ reset }: { reset: () => void }) {
  return (
    <>
      <GlobalNavbar />
      <main
        id="main-content"
        className="mx-auto w-full max-w-screen-xl px-4 py-16 sm:px-6 xl:px-10"
      >
        <section role="alert" className="mx-auto max-w-xl text-center">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            Could not load this trip
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            No changes were made. Please try again.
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
