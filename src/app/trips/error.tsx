"use client";

import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export default function TripsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="mx-auto max-w-2xl px-4 py-16">
      <Card variant="dashed" className="text-center">
        <h1 className="font-display text-2xl font-semibold leading-[1.2]">
          Could not load your trips
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your trips are temporarily unavailable. Please try again.
        </p>
        <Button className="mt-5" onClick={reset}>
          Try again
        </Button>
      </Card>
    </main>
  );
}
