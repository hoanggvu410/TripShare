import "server-only";

import { revalidatePath } from "next/cache";

/**
 * Plan 36 G2, G-D6: /plans/[publicPlanId] is a static page kept on the CDN for up to an hour.
 * Call this after the commit that publishes, re-publishes or unpublishes a plan, deletes its Trip,
 * or changes one of its public photos, so the change is visible (or gone) at once. Outside a
 * Next.js request (scripts, unit tests) there is no cache to clear: that is logged, not thrown,
 * because the database change has already been committed.
 */
/** Làm mới cache trang plan công khai. */
export function revalidatePublicPlanPage(publicPlanId: string): void {
  try {
    // Plan 39 J-D3: the page is rendered once per locale under src/app/[lang]/.
    for (const lang of ["en", "vi"]) revalidatePath(`/${lang}/plans/${publicPlanId}`);
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "revalidate_public_plan_failed",
        name: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
}
