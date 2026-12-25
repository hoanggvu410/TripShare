import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "leaflet/dist/leaflet.css";

import { getSiteUrl } from "@/shared/env/server";
import { AuthToastBridge } from "@/modules/identity/ui/auth-toast-bridge";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { isLocale, LOCALES, toLocale } from "@/shared/i18n/locales";
import { layoutMessages } from "@/shared/layout/messages";
import { Toaster } from "@/shared/ui/sonner";

import { fontVariables, THEME_SCRIPT } from "@/app/fonts";

import "../globals.css";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề và mô tả mặc định của toàn ứng dụng. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  const description = layoutMessages[toLocale(lang)].metaDescription;
  return {
    metadataBase: getSiteUrl(),
    title: "TripShare",
    description,
    // Plan 41 L28: what a chat app shows when someone pastes a link. A page that sets its own
    // openGraph replaces this block. The photo is public domain (public/landing/CREDITS.md).
    openGraph: {
      type: "website",
      siteName: "TripShare",
      title: "TripShare",
      description,
      images: ["/landing/dalat.jpg"],
    },
    twitter: { card: "summary_large_image" },
  };
}

// Plan 39 J-D3: src/proxy.ts rewrites every page URL to /{lang}/..., so each locale is its own
// static page while the address bar keeps the bare path. Any other value is not a page.
/** Khai báo các ngôn ngữ để dựng trang tĩnh. */
export function generateStaticParams(): Array<{ lang: string }> {
  return LOCALES.map((lang) => ({ lang }));
}

// Typed by hand: CI runs `tsc` before `next build` generates LayoutProps.
/** Layout gốc: kiểm tra ngôn ngữ, bọc theme và các provider. */
export default async function RootLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode } & LangParams>) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = layoutMessages[lang];
  return (
    <html lang={lang} className={fontVariables} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: THEME_SCRIPT,
          }}
        />
      </head>
      <body>
        <LocaleProvider locale={lang}>
          {/* Link bỏ qua tới nội dung chính */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-elevated focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {t.skipToContent}
          </a>
          {children}
          <AuthToastBridge />
          <Toaster />
        </LocaleProvider>
      </body>
    </html>
  );
}
