import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { listDestinationSuggestions, listPublicPlans, resolveCurrentUser } = vi.hoisted(() => ({
  listDestinationSuggestions: vi.fn().mockResolvedValue(["Đà Nẵng", "Hội An", "Tokyo", "Paris"]),
  listPublicPlans: vi.fn(),
  resolveCurrentUser: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/modules/community/server", () => ({ listDestinationSuggestions, listPublicPlans }));
vi.mock("@/modules/identity/session", () => ({ resolveCurrentUser }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/discover",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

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
      sort: "newest",
    });
    expect(screen.getByRole("heading", { name: "Kyoto Cultural Escape" })).toBeVisible();
    expect(screen.getByRole("link", { name: "More itineraries" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=4&cursor=opaque-cursor",
    );
    expect(screen.queryByText(/undefined|null/i)).not.toBeInTheDocument();
  });

  it("shows the signed-in user in the navbar", async () => {
    resolveCurrentUser.mockResolvedValueOnce({ name: "Linh", image: null });

    render(await DiscoverPage({ searchParams: Promise.resolve({ durationDays: "0" }) }));

    for (const link of screen.getAllByRole("link", { name: "Open Linh's profile" })) {
      expect(link).toHaveAttribute("href", "/profile");
    }
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("keeps the guest navbar when the session cannot be resolved", async () => {
    resolveCurrentUser.mockRejectedValueOnce(new Error("Account is disabled."));

    render(await DiscoverPage({ searchParams: Promise.resolve({ durationDays: "0" }) }));

    for (const link of screen.getAllByRole("link", { name: "Account" })) {
      expect(link).toHaveAttribute("href", "/profile");
    }
    expect(screen.queryByRole("link", { name: /profile$/ })).not.toBeInTheDocument();
  });
});
