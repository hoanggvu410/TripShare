import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "leaflet/dist/leaflet.css";

import { AuthToastBridge } from "@/modules/identity/ui/auth-toast-bridge";
import { Toaster } from "@/shared/ui/sonner";

import { fontVariables, THEME_SCRIPT } from "@/app/fonts";

import "../globals.css";

export const metadata: Metadata = {
  title: "TripShare",
  description: "Plan trips and share expenses together.",
};

// Plan 39 J-D3: src/proxy.ts rewrites every page URL to /{lang}/..., so each locale is its own
// static page while the address bar keeps the bare path. Any other value is not a page.
const LANGS = ["en", "vi"] as const;

export function generateStaticParams(): Array<{ lang: string }> {
  return LANGS.map((lang) => ({ lang }));
}

// Typed by hand: CI runs `tsc` before `next build` generates LayoutProps.
export default async function RootLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ lang: string }> }>) {
  const { lang } = await params;
  if (!(LANGS as readonly string[]).includes(lang)) notFound();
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
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-elevated focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        {children}
        <AuthToastBridge />
        <Toaster />
      </body>
    </html>
  );
}
