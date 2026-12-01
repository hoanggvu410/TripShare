import type { Metadata } from "next";

import NotFound from "@/app/[lang]/not-found";
import { fontVariables, THEME_SCRIPT } from "@/app/fonts";

import "./globals.css";

export const metadata: Metadata = { title: "Page not found · TripShare" };

/**
 * Plan 39 J-D7: the root layout sits under the dynamic [lang] segment, so a URL that matches no
 * route never reaches it and Next would show its bare default 404. This document renders the
 * app's own not-found page instead. J1 picks the locale.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <NotFound />
      </body>
    </html>
  );
}
