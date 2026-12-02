"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { layoutMessages } from "@/shared/layout/messages";
import { Button } from "@/shared/ui/button";

/** App-level error boundary (M9-F1) for pages without a closer `error.tsx`. */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useMessages(layoutMessages).errorPage;
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <>
      <GlobalNavbar />
      <main id="main-content" className="mx-auto w-full max-w-xl px-5 py-20 text-center">
        <section role="alert">
          <h1 className="font-display text-2xl font-bold">{t.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">{t.body}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => retry()}>{t.retry}</Button>
            <Button asChild variant="secondary">
              <Link href="/discover">{t.explore}</Link>
            </Button>
          </div>
        </section>
      </main>
    </>
  );
}
