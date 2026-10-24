"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

import "./globals.css";

/**
 * Last-resort boundary when the root layout itself fails (M9-F1). It renders its own document,
 * so it imports the global styles and applies the saved theme the same way the root layout does.
 */
export default function GlobalError({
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
    <html lang="en">
      <head>
        <title>Something went wrong · TripShare</title>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{const t=localStorage.getItem("tripshare-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}',
          }}
        />
      </head>
      <body>
        <main className="mx-auto w-full max-w-xl px-5 py-24 text-center">
          <section role="alert">
            <h1 className="text-2xl font-bold">Something went wrong</h1>
            <p className="mt-3 text-sm text-muted-foreground">Please try again.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => retry()}
                className="inline-flex min-h-11 items-center rounded-control bg-primary-fill px-5 font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Try again
              </button>
              <Link
                href="/discover"
                className="inline-flex min-h-11 items-center rounded-control border border-border px-5 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Go to Explore
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
