import type { MetadataRoute } from "next";

import { listSitemapPlans } from "@/modules/community/server";
import { getSiteUrl } from "@/shared/env/server";

// Plan 41 L28. Read from the database when a crawler asks, so a build needs no database.
export const dynamic = "force-dynamic";

/** Tệp sitemap.xml: trang chủ, Khám phá và các plan công khai. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = getSiteUrl();
  if (!site) return [];
  const url = (path: string) => new URL(path, site).toString();
  const plans = await listSitemapPlans();
  return [
    { url: url("/") },
    { url: url("/discover") },
    ...plans.map((plan) => ({ url: url(`/plans/${plan.id}`), lastModified: plan.updatedAt })),
  ];
}
