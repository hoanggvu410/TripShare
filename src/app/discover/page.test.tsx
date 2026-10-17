import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { listPublicPlans } = vi.hoisted(() => ({ listPublicPlans: vi.fn() }));

vi.mock("@/services/public-plan-service", () => ({ listPublicPlans }));
vi.mock("next/navigation", () => ({ usePathname: () => "/discover" }));

import DiscoverPage from "@/app/discover/page";

describe("DiscoverPage", () => {
  it("rejects invalid query values without reading public plans", async () => {
    const page = await DiscoverPage({
      searchParams: Promise.resolve({ durationDays: "0" }),
    });
    render(page);

    expect(screen.getByRole("alert")).toHaveTextContent("Filters couldn't be applied");
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover",
    );
    expect(listPublicPlans).not.toHaveBeenCalled();
  });

  it("renders real service results and preserves filters in cursor continuation", async () => {
    listPublicPlans.mockResolvedValueOnce({
      items: [
        {
          id: "public-plan-1",
          title: "Kyoto Cultural Escape",
          description: null,
          destination: "Kyoto, Japan",
          durationDays: 4,
          author: { name: "Minh Le" },
          publishedAt: "2026-10-05T09:30:00.000Z",
        },
      ],
      nextCursor: "opaque-cursor",
    });

    const page = await DiscoverPage({
      searchParams: Promise.resolve({
        q: "  temple  ",
        destination: "Kyoto, Japan",
        durationDays: "4",
      }),
    });
    render(page);

    expect(listPublicPlans).toHaveBeenCalledWith({
      q: "temple",
      destination: "Kyoto, Japan",
      durationDays: 4,
      limit: 20,
    });
    expect(screen.getByRole("heading", { name: "Kyoto Cultural Escape" })).toBeVisible();
    expect(screen.getByRole("link", { name: "More itineraries" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=4&cursor=opaque-cursor",
    );
    expect(screen.queryByText(/undefined|null/i)).not.toBeInTheDocument();
  });
});
