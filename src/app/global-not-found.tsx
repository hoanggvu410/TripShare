import type { Metadata } from "next";
import { cookies, headers } from "next/headers";

import NotFound from "@/app/[lang]/not-found";
import { fontVariables, THEME_SCRIPT } from "@/app/fonts";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { LOCALE_COOKIE, resolveLocale, type Locale } from "@/shared/i18n/locales";
import { layoutMessages } from "@/shared/layout/messages";

import "./globals.css";

// Same choice as src/proxy.ts (J-D2): this file gets no params, so read the request directly.
/** Chọn ngôn ngữ cho request theo cookie và trình duyệt. */
async function requestLocale(): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return resolveLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerList.get("accept-language"),
  });
}

/** Tạo tiêu đề trang 404 toàn cục. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: layoutMessages[await requestLocale()].notFound.documentTitle };
}

/**
 * Plan 39 J-D7: the root layout sits under the dynamic [lang] segment, so a URL that matches no
 * route never reaches it and Next would show its bare default 404. This document renders the
 * app's own not-found page instead, in the visitor's language.
 */
/** Trang 404 toàn cục cho URL không khớp route nào. */
export default async function GlobalNotFound() {
  const locale = await requestLocale();
  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <LocaleProvider locale={locale}>
          <NotFound />
        </LocaleProvider>
      </body>
    </html>
  );
}
