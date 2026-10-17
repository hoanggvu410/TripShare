"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function TripsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="mx-auto max-w-2xl px-4 py-16">
      <Card variant="dashed" className="text-center">
        <h1 className="font-editorial text-2xl">Could not load your trips</h1>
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
