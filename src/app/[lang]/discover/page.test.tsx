import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

import DiscoverPage from "@/app/[lang]/discover/page";
import DiscoverError from "@/app/[lang]/discover/error";
import DiscoverLoading from "@/app/[lang]/discover/loading";
import { generateMetadata } from "@/app/[lang]/discover/page";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const EN = Promise.resolve({ lang: "en" });

const engagement = { likeCount: 2, viewCount: 30, commentCount: 1, cloneCount: 0 };

function planItem(id: string) {
  return {
    id,
    title: `Plan ${id}`,
    description: null,
    destination: "Hue",
    durationDays: 2,
    author: { name: "Minh Le" },
    publishedAt: "2026-10-05T09:30:00.000Z",
    coverKey: null,
    engagement,
  };
}

describe("DiscoverPage", () => {
  it("rejects invalid query values without reading public plans", async () => {
    const page = await DiscoverPage({
      params: EN,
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
          coverKey: null,
          engagement,
        },
      ],
      nextCursor: "opaque-cursor",
    });

    const page = await DiscoverPage({
      params: EN,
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

    render(
      await DiscoverPage({ params: EN, searchParams: Promise.resolve({ durationDays: "0" }) }),
    );

    for (const link of screen.getAllByRole("link", { name: "Open Linh's profile" })) {
      expect(link).toHaveAttribute("href", "/profile");
    }
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("keeps the guest navbar when the session cannot be resolved", async () => {
    resolveCurrentUser.mockRejectedValueOnce(new Error("Account is disabled."));

    render(
      await DiscoverPage({ params: EN, searchParams: Promise.resolve({ durationDays: "0" }) }),
    );

    // A guest gets a labelled Sign in button that returns to Explore, not an anonymous icon.
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) {
      expect(link).toHaveAttribute("href", "/login?callbackUrl=%2Fdiscover");
    }
    expect(screen.queryByRole("link", { name: /profile$/ })).not.toBeInTheDocument();
  });

  it("passes sort=likes to the service, labels the list and keeps the sort in links (Wave B)", async () => {
    listPublicPlans.mockClear();
    listPublicPlans.mockResolvedValueOnce({ items: [planItem("a")], nextCursor: "likes-cursor" });

    render(
      await DiscoverPage({
        params: EN,
        searchParams: Promise.resolve({ sort: "likes", destination: "Hue" }),
      }),
    );

    expect(listPublicPlans).toHaveBeenCalledWith(expect.objectContaining({ sort: "likes" }));
    expect(screen.getByRole("heading", { name: "Most liked itineraries" })).toBeVisible();
    expect(screen.getByRole("link", { name: "More itineraries" })).toHaveAttribute(
      "href",
      "/discover?destination=Hue&sort=likes&cursor=likes-cursor",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Sort itineraries, currently Most liked" }),
    );
    const menu = screen.getByRole("menu", { name: "Sort itineraries" });
    expect(within(menu).getByRole("menuitemradio", { name: "Most liked" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: "Newest" })).toHaveAttribute(
      "href",
      "/discover?destination=Hue",
    );
    expect(within(menu).getByRole("menuitemradio", { name: "Newest" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("never writes sort=newest into links", async () => {
    listPublicPlans.mockResolvedValueOnce({ items: [planItem("a")], nextCursor: "c1" });

    render(await DiscoverPage({ params: EN, searchParams: Promise.resolve({ q: "beach" }) }));

    expect(screen.getByRole("link", { name: "More itineraries" })).toHaveAttribute(
      "href",
      "/discover?q=beach&cursor=c1",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Sort itineraries, currently Newest" }),
    );
    const menu = screen.getByRole("menu", { name: "Sort itineraries" });
    expect(within(menu).getByRole("menuitemradio", { name: "Most liked" })).toHaveAttribute(
      "href",
      "/discover?q=beach&sort=likes",
    );
    expect(within(menu).getByRole("menuitemradio", { name: "Newest" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("puts the Filters button beside Sort and passes people and spend to the service (Wave J)", async () => {
    listPublicPlans.mockClear();
    listPublicPlans.mockResolvedValueOnce({ items: [planItem("a")], nextCursor: "c2" });

    render(
      await DiscoverPage({
        params: EN,
        searchParams: Promise.resolve({ people: "3-5", spend: "medium", sort: "likes" }),
      }),
    );

    expect(listPublicPlans).toHaveBeenCalledWith(
      expect.objectContaining({ people: "3-5", spend: "medium", sort: "likes" }),
    );
    // No chip rows under the search; the controls sit in the list heading row.
    expect(screen.queryByRole("group", { name: "People" })).not.toBeInTheDocument();
    const filters = screen.getByRole("button", { name: "Filters, 2 active" });
    const sort = screen.getByRole("button", { name: "Sort itineraries, currently Most liked" });
    expect(filters.parentElement?.parentElement).toBe(sort.parentElement?.parentElement);
    expect(filters).toHaveTextContent("2");

    // The search box carries both filters.
    const search = screen.getByRole("search");
    expect(search.querySelector('input[name="people"]')).toHaveValue("3-5");
    expect(search.querySelector('input[name="spend"]')).toHaveValue("medium");

    await userEvent.click(filters);
    const menu = screen.getByRole("menu", { name: "Filter itineraries" });
    expect(within(menu).getByRole("menuitemradio", { name: "3–5 people" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: /^Mid-range/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: /^Premium/ })).toHaveAttribute(
      "href",
      "/discover?people=3-5&spend=high&sort=likes",
    );
    expect(within(menu).getByRole("menuitem", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover?sort=likes",
    );
    // The active-filter row below keeps its own remove buttons and Clear filters.
    expect(screen.getByRole("link", { name: "Remove people filter 3–5 people" })).toBeVisible();
  });

  it("hides the Filters button when the query is invalid", async () => {
    render(await DiscoverPage({ params: EN, searchParams: Promise.resolve({ people: "9" }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Filters couldn't be applied");
    expect(screen.queryByRole("button", { name: /^Filters/ })).not.toBeInTheDocument();
  });

  it("treats an unknown sort as an invalid filter", async () => {
    listPublicPlans.mockClear();

    render(await DiscoverPage({ params: EN, searchParams: Promise.resolve({ sort: "popular" }) }));

    expect(screen.getByRole("alert")).toHaveTextContent("Filters couldn't be applied");
    expect(listPublicPlans).not.toHaveBeenCalled();
  });
});

describe("DiscoverPage in Vietnamese (Wave J)", () => {
  it("translates the metadata, the page and the invalid filter state", async () => {
    const VI = Promise.resolve({ lang: "vi" });
    expect(await generateMetadata({ params: VI })).toEqual({
      title: "Khám phá lịch trình · TripShare",
      description: "Tìm lịch trình do cộng đồng TripShare chia sẻ.",
    });

    const { container } = render(
      <LocaleProvider locale="vi">
        {await DiscoverPage({ params: VI, searchParams: Promise.resolve({ durationDays: "0" }) })}
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Đi đâu tiếp đây?" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Không áp dụng được bộ lọc");
    expect(screen.getByRole("link", { name: "Xóa bộ lọc" })).toHaveAttribute("href", "/discover");
    expect(findEnglishLeft(container, [exploreMessages])).toEqual([]);
  });

  it("translates the Filters button and panel on a valid page", async () => {
    const VI = Promise.resolve({ lang: "vi" });
    listPublicPlans.mockResolvedValueOnce({ items: [], nextCursor: null });

    const { container } = render(
      <LocaleProvider locale="vi">
        {await DiscoverPage({
          params: VI,
          searchParams: Promise.resolve({ people: "1", spend: "high" }),
        })}
      </LocaleProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Bộ lọc, 2 đang bật" }));
    const menu = screen.getByRole("menu", { name: "Lọc lịch trình" });
    expect(within(menu).getByRole("menuitemradio", { name: "Một mình" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: /^Cao cấp/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitem", { name: "Xóa bộ lọc" })).toBeVisible();
    expect(findEnglishLeft(container, [exploreMessages], ["Traveler"])).toEqual([]);
  });

  it("translates the loading and error states", () => {
    const { container, unmount } = render(
      <LocaleProvider locale="vi">
        <DiscoverLoading />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Đang tìm lịch trình" })).toBeVisible();
    expect(findEnglishLeft(container, [exploreMessages])).toEqual([]);
    unmount();

    const error = render(
      <LocaleProvider locale="vi">
        <DiscoverError reset={() => {}} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Không tải được lịch trình" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeVisible();
    expect(findEnglishLeft(error.container, [exploreMessages])).toEqual([]);
  });
});
