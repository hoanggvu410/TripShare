// @vitest-environment node
// Plan 36 G2: the public plan page is static and cached on the CDN, so it must never read the
// session or load anything for a particular viewer.
import { describe, expect, it, vi } from "vitest";

const { getPublicPlan, listPublicPlanComments, listMorePlansByAuthor } = vi.hoisted(() => ({
  getPublicPlan: vi.fn(async (): Promise<Record<string, unknown>> => ({ id: "p1" })),
  listPublicPlanComments: vi.fn(async () => ({ items: [], nextCursor: null })),
  listMorePlansByAuthor: vi.fn(async () => []),
}));
vi.mock("@/modules/identity/server/auth", () => {
  throw new Error("The static public plan page must not import the session.");
});
vi.mock("@/modules/identity/session", () => {
  throw new Error("The static public plan page must not import the session.");
});
vi.mock("@/modules/community/server", () => ({
  getPublicPlan,
  listPublicPlanComments,
  listMorePlansByAuthor,
}));

import { AppError } from "@/shared/http/errors";
import PublicPlanPage, {
  generateMetadata,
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
    expect(listMorePlansByAuthor).toHaveBeenCalledWith("p1");
  });
});

describe("/plans/[publicPlanId] in Vietnamese (Wave J)", () => {
  it("names the plan and its cover in link previews", async () => {
    getPublicPlan.mockResolvedValueOnce({
      id: "p2",
      title: "Huế 3 ngày",
      description: null,
      destination: "Huế",
      durationDays: 3,
      coverKey: "tropical-beach",
      coverPhoto: null,
    });
    expect(
      await generateMetadata({ params: Promise.resolve({ lang: "vi", publicPlanId: "p2" }) }),
    ).toMatchObject({
      title: "Huế 3 ngày · TripShare",
      description: "Lịch trình 3 ngày ở Huế. Xem và sao chép về chuyến đi của bạn.",
      alternates: { canonical: "/plans/p2" },
      openGraph: { title: "Huế 3 ngày", images: ["/covers/tropical-beach-1600.webp"] },
    });
  });

  it("reads the locale from the [lang] param only, for metadata and the page", async () => {
    getPublicPlan.mockRejectedValue(
      new AppError({ code: "PUBLIC_PLAN_NOT_FOUND", message: "Not found.", status: 404 }),
    );
    expect(
      await generateMetadata({ params: Promise.resolve({ lang: "vi", publicPlanId: "p1" }) }),
    ).toEqual({
      title: "Lịch trình từ cộng đồng · TripShare",
      description: "Xem một lịch trình do cộng đồng TripShare chia sẻ.",
    });
    expect(
      await generateMetadata({ params: Promise.resolve({ lang: "en", publicPlanId: "p1" }) }),
    ).toEqual({
      title: "Community itinerary · TripShare",
      description: "Explore an itinerary shared by the TripShare community.",
    });
    getPublicPlan.mockResolvedValue({ id: "p1" });
    const page = await PublicPlanPage({
      params: Promise.resolve({ lang: "vi", publicPlanId: "p1" }),
    });
    type Element = { props: { children?: unknown; locale?: string } };
    const container = (page.props as Element["props"]).children as Element[];
    const detail = container[1]!.props.children as Element;
    expect(detail.props.locale).toBe("vi");
  });
});
