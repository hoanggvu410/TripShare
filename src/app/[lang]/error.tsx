"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { Button } from "@/shared/ui/button";

/** App-level error boundary (M9-F1) for pages without a closer `error.tsx`. */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <>
      <GlobalNavbar />
      <main id="main-content" className="mx-auto w-full max-w-xl px-5 py-20 text-center">
        <section role="alert">
          <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
          <p className="mt-3 text-sm text-muted-foreground">Please try again.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => retry()}>Try again</Button>
            <Button asChild variant="secondary">
              <Link href="/discover">Go to Explore</Link>
            </Button>
          </div>
        </section>
      </main>
    </>
  );
}
