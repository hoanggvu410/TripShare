// @vitest-environment node
// Plan 36 G2: the public plan page is static and cached on the CDN, so it must never read the
// session or load anything for a particular viewer.
import { describe, expect, it, vi } from "vitest";

const { getPublicPlan, listPublicPlanComments } = vi.hoisted(() => ({
  getPublicPlan: vi.fn(async () => ({ id: "p1" })),
  listPublicPlanComments: vi.fn(async () => ({ items: [], nextCursor: null })),
}));
vi.mock("@/auth", () => {
  throw new Error("The static public plan page must not import the session.");
});
vi.mock("@/modules/identity/session", () => {
  throw new Error("The static public plan page must not import the session.");
});
vi.mock("@/modules/community/server", () => ({ getPublicPlan, listPublicPlanComments }));

import PublicPlanPage, {
  generateStaticParams,
  revalidate,
} from "@/app/[lang]/plans/[publicPlanId]/page";

describe("/plans/[publicPlanId] (plan 36 G2, G-D6)", () => {
  it("is regenerated at most hourly and rendered on first visit", () => {
    expect(revalidate).toBe(3600);
    expect(generateStaticParams()).toEqual([]);
  });

  it("loads the plan and its comments as a signed-out visitor", async () => {
    await PublicPlanPage({ params: Promise.resolve({ publicPlanId: "p1" }) });
    expect(getPublicPlan).toHaveBeenCalledWith("p1", null);
    expect(listPublicPlanComments).toHaveBeenCalledWith("p1", expect.any(Object), null);
  });
});
