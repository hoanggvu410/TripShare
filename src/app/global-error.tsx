"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import { localeFromCookieHeader, type Locale } from "@/shared/i18n/locales";
import { layoutMessages } from "@/shared/layout/messages";

import "./globals.css";

/**
 * Last-resort boundary when the root layout itself fails (M9-F1). It renders its own document,
 * so it imports the global styles and applies the saved theme the same way the root layout does.
 * There is no LocaleProvider here: the language comes from the locale cookie once in the browser
 * (English on the server and during hydration, so the markup always matches).
 */
/** Đăng ký lắng nghe rỗng cho useSyncExternalStore. */
const subscribe = () => () => {};
/** Đọc ngôn ngữ từ cookie ở trình duyệt. */
const cookieLocale = (): Locale => localeFromCookieHeader(document.cookie) ?? "en";
/** Ngôn ngữ mặc định khi render ở server. */
const serverLocale = (): Locale => "en";

/** Giao diện lỗi cuối cùng khi cả layout gốc bị hỏng. */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const locale = useSyncExternalStore(subscribe, cookieLocale, serverLocale);
  const t = layoutMessages[locale].errorPage;
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang={locale}>
      <head>
        <title>{t.documentTitle}</title>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("tripshare-theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}',
          }}
        />
      </head>
      <body>
        <main className="mx-auto w-full max-w-xl px-5 py-24 text-center">
          {/* Khối báo lỗi */}
          <section role="alert">
            <h1 className="text-2xl font-bold">{t.title}</h1>
            <p className="mt-3 text-sm text-muted-foreground">{t.body}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {/* Nút Thử lại */}
              <button
                type="button"
                onClick={() => retry()}
                className="inline-flex min-h-11 items-center rounded-control bg-primary-fill px-5 font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.retry}
              </button>
              {/* Link Khám phá */}
              <Link
                href="/discover"
                className="inline-flex min-h-11 items-center rounded-control border border-border px-5 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.explore}
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
