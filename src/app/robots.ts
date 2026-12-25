import type { MetadataRoute } from "next";

import { getSiteUrl } from "@/shared/env/server";

// Plan 41 L28. Reads APP_URL when asked, not at build time.
export const dynamic = "force-dynamic";

/** Tệp robots.txt: cho phép trang công khai, bỏ qua trang riêng tư và API. */
export default function robots(): MetadataRoute.Robots {
  const site = getSiteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/trips", "/profile", "/admin", "/invites", "/offline"],
    },
    ...(site ? { sitemap: new URL("/sitemap.xml", site).toString() } : {}),
  };
}
