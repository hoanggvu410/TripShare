import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  buildDiscoverHref,
  DiscoverCreatorCallout,
  DiscoverFilterMenu,
  DiscoverHero,
  hasActiveDiscoverFilters,
  LatestPlansSection,
  PublicPlanCard,
  PublicPlanFilters,
} from "@/modules/community/ui/explore/discover";
import type { PublicPlanListItemDto } from "@/modules/community/domain/dto";
import { COVER_KEYS, coverImagePath } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { communityMessages } from "@/modules/community/ui/messages";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const routerPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: routerPush, refresh: vi.fn() }) }));

function pathOf(image: Element | null | undefined) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

const publicPlan: PublicPlanListItemDto = {
  id: "kyoto-cultural-escape",
  title: "Kyoto Cultural Escape",
  description: "Temple mornings and neighborhood food stops across four thoughtful days.",
  destination: "Kyoto, Japan",
  durationDays: 4,
  author: { name: "Minh Le" },
  publishedAt: "2026-09-24T09:30:00.000Z",
  coverKey: null,
  coverPhoto: null,
  groupSize: null,
  spend: null,
  engagement: { likeCount: 0, viewCount: 0, commentCount: 0, cloneCount: 0 },
};

describe("Discover", () => {
  it("renders only public list metadata and the canonical detail link", () => {
    render(<PublicPlanCard plan={publicPlan} referenceDate="2026-09-26T00:00:00.000Z" />);

    expect(screen.getByRole("heading", { name: publicPlan.title })).toBeVisible();
    // M9-F7 C2: title, description, author and share date; no destination/duration line.
    expect(screen.getByText(publicPlan.author.name, { selector: "p" })).toBeVisible();
    const shared = screen.getByText(/ago|Today|Yesterday|d{4}/, { selector: "time" });
    expect(shared).toHaveAttribute("dateTime", publicPlan.publishedAt);
    // Wave B: counts are real engagement now; only fabricated trust badges stay out.
    expect(screen.queryByText(/verified/i)).not.toBeInTheDocument();
    expect(screen.getByTitle(publicPlan.author.name)).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: publicPlan.title })).toHaveAttribute(
      "href",
      `/plans/${publicPlan.id}`,
    );
    expect(screen.queryByText(/favorite/i)).not.toBeInTheDocument();
  });

  it("marks each card with a decorative destination cover and no initials", () => {
    const { container } = render(
      <PublicPlanCard plan={publicPlan} referenceDate="2026-09-26T00:00:00.000Z" />,
    );

    const mark = container.querySelector("[data-tone]");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveTextContent("");
    expect(mark?.querySelector("img")?.getAttribute("src")).toContain(
      destinationCoverSrc(publicPlan.destination),
    );
  });

  it("puts a large decorative 16:9 cover on top of the card", () => {
    const { container } = render(
      <PublicPlanCard
        plan={{ ...publicPlan, coverKey: "mountain-temple" }}
        referenceDate="2026-09-26T00:00:00.000Z"
      />,
    );

    const card = container.querySelector("article")!;
    const cover = card.querySelector("[data-cover-key]") as HTMLElement;
    expect(cover).toHaveAttribute("data-cover-key", "mountain-temple");
    expect(cover).toHaveAttribute("data-cover-state", "image");
    expect(cover).toHaveAttribute("aria-hidden", "true");
    expect(cover).toHaveClass("aspect-video", "w-full");
    const image = cover.querySelector("img");
    expect(pathOf(image)).toBe(coverImagePath("mountain-temple", 800));
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("heading", { name: publicPlan.title })).toBeVisible();
    expect(screen.queryByText(/share this/i)).not.toBeInTheDocument();
  });

  it("loads the covers of the first row (four cards) eagerly and the rest lazily", () => {
    const plans = COVER_KEYS.slice(0, 5).map((coverKey, index) => ({
      ...publicPlan,
      id: `plan-${index}`,
      title: `Plan ${index}`,
      coverKey,
    }));
    const { container } = render(
      <LatestPlansSection plans={plans} referenceDate="2026-09-26T00:00:00.000Z" />,
    );

    const loading = Array.from(container.querySelectorAll("article"), (article) =>
      article.querySelector("[data-cover-key] img")?.getAttribute("loading"),
    );
    expect(loading).toEqual(["eager", "eager", "eager", "eager", "lazy"]);
  });

  it("keeps the 16:9 frame and shows the marble when the cover file is missing", () => {
    const { container } = render(
      <PublicPlanCard
        plan={{ ...publicPlan, coverKey: "mountain-temple" }}
        referenceDate="2026-09-26T00:00:00.000Z"
      />,
    );
    const cover = container.querySelector("[data-cover-key='mountain-temple']") as HTMLElement;

    fireEvent.error(cover.querySelector("img")!);

    expect(cover).toHaveAttribute("data-cover-state", "fallback");
    expect(cover).toHaveClass("aspect-video", "w-full");
    expect(pathOf(cover.querySelector("[data-tone] img"))).toBe(
      destinationCoverSrc(publicPlan.destination),
    );
  });

  it("uses the marble cover frame when the plan has no cover or an unknown key", () => {
    for (const coverKey of [null, "retired-cover"]) {
      const { container, unmount } = render(
        <PublicPlanCard plan={{ ...publicPlan, coverKey }} referenceDate="2026-09-26" />,
      );
      const cover = container.querySelector("article [data-cover-state]")!;
      expect(cover).toHaveAttribute("data-cover-state", "fallback");
      expect(cover).toHaveClass("aspect-video");
      expect(cover.querySelector("[data-tone]")).not.toBeNull();
      unmount();
    }
  });

  it("has one search box with a Search button and destination suggestions (M9-F7)", () => {
    render(<DiscoverHero query="temple" suggestions={["Đà Nẵng", "Kyoto, Japan"]} />);

    expect(screen.getByRole("heading", { level: 1, name: "Where to next?" })).toBeVisible();
    const search = screen.getByRole("search");
    expect(within(search).getByRole("searchbox", { name: "Search itineraries" })).toHaveValue(
      "temple",
    );
    expect(within(search).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(search).queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(within(search).getByRole("button", { name: "Search" })).toHaveAttribute(
      "type",
      "submit",
    );
    const suggestions = screen.getByRole("list", { name: "Suggested destinations" });
    expect(
      within(suggestions)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Đà Nẵng", `/discover?q=${encodeURIComponent("Đà Nẵng").replace(/%20/g, "+")}`],
      ["Kyoto, Japan", "/discover?q=Kyoto%2C+Japan"],
    ]);
  });

  it("hides the suggestion list when there are no suggestions", () => {
    render(<DiscoverHero query="" />);
    expect(screen.queryByRole("list", { name: "Suggested destinations" })).not.toBeInTheDocument();
  });

  it("offers Plan with AI under the search only when the page enables it (wave A)", () => {
    const { unmount } = render(<DiscoverHero query="" suggestions={["Đà Nẵng"]} />);
    expect(screen.queryByRole("link", { name: "Plan with AI" })).not.toBeInTheDocument();
    unmount();

    render(<DiscoverHero query="" suggestions={["Đà Nẵng"]} planDraftEnabled />);
    const link = screen.getByRole("link", { name: "Plan with AI" });
    expect(link).toHaveAttribute("href", "/trips/new/draft");
    // After the search box and the destination chips, so search stays the first action.
    expect(
      screen.getByRole("search").compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("sends signed-out visitors through sign-in to Plan with AI (plan 30 §4.4)", () => {
    render(
      <DiscoverHero
        query=""
        planDraftEnabled
        planDraftHref="/login?callbackUrl=%2Ftrips%2Fnew%2Fdraft"
      />,
    );
    expect(screen.getByRole("link", { name: "Plan with AI" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Ftrips%2Fnew%2Fdraft",
    );
  });

  it("removes one active filter while preserving the other query values", () => {
    render(<PublicPlanFilters query="temple lanes" destination="Kyoto, Japan" durationDays="4" />);

    expect(
      screen.getByRole("link", { name: "Remove destination filter Kyoto, Japan" }),
    ).toHaveAttribute("href", "/discover?q=temple+lanes&durationDays=4");
    expect(screen.getByRole("link", { name: "Remove 4-day filter" })).toHaveAttribute(
      "href",
      "/discover?q=temple+lanes&destination=Kyoto%2C+Japan",
    );
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover",
    );
  });

  it("does not show redundant status labels when no filters are active", () => {
    const { container } = render(<PublicPlanFilters query="" destination="" durationDays="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("builds an opaque-cursor continuation without losing active filters", () => {
    expect(
      buildDiscoverHref({
        query: "food",
        destination: "Da Nang, Vietnam",
        durationDays: "3",
        cursor: "opaque-cursor",
      }),
    ).toBe("/discover?q=food&destination=Da+Nang%2C+Vietnam&durationDays=3&cursor=opaque-cursor");
  });

  it("renders a real continuation link and no fabricated aggregate count", () => {
    render(
      <LatestPlansSection
        plans={[publicPlan]}
        referenceDate="2026-09-26T00:00:00.000Z"
        nextHref="/discover?cursor=opaque-cursor"
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Community itineraries" })).toBeVisible();
    expect(screen.queryByText("1 itinerary on this page")).not.toBeInTheDocument();
    expect(screen.queryByText("Recently shared")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "More itineraries" })).toHaveAttribute(
      "href",
      "/discover?cursor=opaque-cursor",
    );
  });

  it("explains an empty community without offering to clear filters that are not applied", () => {
    render(<LatestPlansSection plans={[]} referenceDate="2026-09-26T00:00:00.000Z" />);

    expect(screen.getByRole("heading", { name: "No shared itineraries yet" })).toBeVisible();
    expect(screen.queryByText("No matching itineraries")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("offers to clear filters only when filtering returned nothing", () => {
    render(
      <LatestPlansSection plans={[]} referenceDate="2026-09-26T00:00:00.000Z" hasActiveFilters />,
    );

    expect(screen.getByRole("heading", { name: "No matching itineraries" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover",
    );
  });

  it("shows the four engagement counts with exact screen-reader labels (Wave B)", () => {
    render(
      <PublicPlanCard
        plan={{
          ...publicPlan,
          engagement: { likeCount: 1, viewCount: 1250, commentCount: 0, cloneCount: 15300 },
        }}
        referenceDate="2026-09-26T00:00:00.000Z"
      />,
    );

    const stats = screen.getByRole("list", { name: "Engagement" });
    const items = within(stats).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "1 like1",
      "0 comments0",
      "1250 views1.3K",
      "15300 clones15.3K",
    ]);
  });

  it("writes sort=likes only for Most liked and keeps filters in the sort links", () => {
    expect(buildDiscoverHref({ sort: "likes" })).toBe("/discover?sort=likes");
    expect(buildDiscoverHref({ sort: "newest" })).toBe("/discover");
    expect(
      buildDiscoverHref({
        query: "temple",
        destination: "Kyoto, Japan",
        durationDays: "4",
        sort: "likes",
        cursor: "abc",
      }),
    ).toBe("/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=4&sort=likes&cursor=abc");
  });

  it("renders the sort links and the matching heading", () => {
    const sortHrefs = { newest: "/discover?q=a", likes: "/discover?q=a&sort=likes" } as const;
    const { rerender } = render(
      <LatestPlansSection
        plans={[publicPlan]}
        referenceDate="2026-09-26T00:00:00.000Z"
        sortHrefs={sortHrefs}
      />,
    );
    expect(screen.getByRole("heading", { name: "Community itineraries" })).toBeVisible();
    // A filter button showing the current ordering; the options appear only when it is opened.
    const button = screen.getByRole("button", { name: "Sort itineraries, currently Newest" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();
    fireEvent.click(button);
    const menu = screen.getByRole("menu", { name: "Sort itineraries" });
    expect(within(menu).getByRole("menuitemradio", { name: "Newest" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: "Most liked" })).toHaveAttribute(
      "href",
      sortHrefs.likes,
    );

    rerender(
      <LatestPlansSection
        plans={[publicPlan]}
        referenceDate="2026-09-26T00:00:00.000Z"
        sort="likes"
        sortHrefs={sortHrefs}
      />,
    );
    expect(screen.getByRole("heading", { name: "Most liked itineraries" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Sort itineraries, currently Most liked" }),
    ).toBeVisible();
  });

  it("keeps the sort when removing a filter or clearing filters", () => {
    render(<PublicPlanFilters query="temple" destination="Kyoto" durationDays="4" sort="likes" />);
    expect(screen.getByRole("link", { name: "Remove destination filter Kyoto" })).toHaveAttribute(
      "href",
      "/discover?q=temple&durationDays=4&sort=likes",
    );
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover?sort=likes",
    );
  });
});

function accessibleName(link: HTMLElement) {
  return link.getAttribute("aria-label") ?? link.textContent;
}

describe("Discover people and budget filters (Wave I)", () => {
  const noFilters = { query: "", destination: "", durationDays: "" };

  it("carries people and spend in every Explore link, before sort and cursor", () => {
    expect(
      buildDiscoverHref({
        query: "temple",
        destination: "Kyoto, Japan",
        durationDays: "4",
        people: "3-5",
        spend: "medium",
        sort: "likes",
        cursor: "abc",
      }),
    ).toBe(
      "/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=4&people=3-5&spend=medium&sort=likes&cursor=abc",
    );
    expect(buildDiscoverHref({ people: "6+" })).toBe("/discover?people=6%2B");
    expect(buildDiscoverHref({ spend: "low" })).toBe("/discover?spend=low");
  });

  it("shows a Filters button beside the sort menu and keeps the panel closed", () => {
    render(
      <LatestPlansSection
        plans={[publicPlan]}
        referenceDate="2026-09-26T00:00:00.000Z"
        sortHrefs={{ newest: "/discover", likes: "/discover?sort=likes" }}
        filtersMenu={<DiscoverFilterMenu {...noFilters} />}
      />,
    );
    const heading = screen.getByRole("heading", { name: "Community itineraries" });
    const filters = screen.getByRole("button", { name: "Filters" });
    const sort = screen.getByRole("button", { name: "Sort itineraries, currently Newest" });
    expect(filters).toHaveAttribute("aria-haspopup", "menu");
    expect(filters).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu", { name: "Filter itineraries" })).not.toBeInTheDocument();
    // Same row as the heading, Filters first, then Sort.
    expect(
      heading.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(filters.compareDocumentPosition(sort) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters.parentElement?.parentElement).toBe(sort.parentElement?.parentElement);
    expect(screen.queryByTestId("filters-count")).not.toBeInTheDocument();
  });

  it("opens a panel with People and Budget options and the current ones checked", async () => {
    render(<DiscoverFilterMenu {...noFilters} people="2" />);

    await userEvent.click(screen.getByRole("button", { name: "Filters, 1 active" }));
    const menu = screen.getByRole("menu", { name: "Filter itineraries" });

    const people = within(menu).getByRole("group", { name: "People" });
    expect(within(people).getAllByRole("menuitemradio").map(accessibleName)).toEqual([
      "Any group size",
      "Solo",
      "2 people",
      "3–5 people",
      "6+ people",
    ]);
    expect(within(people).getByRole("menuitemradio", { name: "2 people" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(people).getByRole("menuitemradio", { name: "Any group size" })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    const budget = within(menu).getByRole("group", { name: "Budget" });
    expect(within(budget).getAllByRole("menuitemradio").map(accessibleName)).toEqual([
      "Any budget",
      "Budget (<₫800K)",
      "Mid-range (₫800K–2.5M)",
      "Premium (>₫2.5M)",
    ]);
    // No budget filter: "Any" is the current choice.
    expect(within(budget).getByRole("menuitemradio", { name: "Any budget" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // Focus lands on the first checked option so the arrow keys start from the current choice.
    expect(within(people).getByRole("menuitemradio", { name: "2 people" })).toHaveFocus();
  });

  it("shows how many of People and Budget are on in a badge and in the button name", () => {
    const { rerender } = render(<DiscoverFilterMenu {...noFilters} people="2" />);
    expect(screen.getByTestId("filters-count")).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBeVisible();

    rerender(<DiscoverFilterMenu {...noFilters} people="2" spend="high" />);
    expect(screen.getByTestId("filters-count")).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Filters, 2 active" })).toBeVisible();

    // Search, destination and duration have their own chips and do not count here.
    rerender(<DiscoverFilterMenu query="temple" destination="Kyoto" durationDays="4" />);
    expect(screen.queryByTestId("filters-count")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters" })).toBeVisible();
  });

  it("keeps the other filters and the sort in option links and drops the cursor", async () => {
    render(
      <DiscoverFilterMenu
        query="temple"
        destination="Kyoto"
        durationDays="4"
        people="1"
        spend="high"
        sort="likes"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Filters, 2 active" }));
    const people = screen.getByRole("group", { name: "People" });
    expect(within(people).getByRole("menuitemradio", { name: "3–5 people" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto&durationDays=4&people=3-5&spend=high&sort=likes",
    );
    expect(within(people).getByRole("menuitemradio", { name: "Any group size" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto&durationDays=4&spend=high&sort=likes",
    );
    const budget = screen.getByRole("group", { name: "Budget" });
    expect(within(budget).getByRole("menuitemradio", { name: /^Mid-range/ })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto&durationDays=4&people=1&spend=medium&sort=likes",
    );
    expect(within(budget).getByRole("menuitemradio", { name: "Any budget" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto&durationDays=4&people=1&sort=likes",
    );
    // "Clear filters" drops People and Budget only.
    expect(screen.getByRole("menuitem", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover?q=temple&destination=Kyoto&durationDays=4&sort=likes",
    );
  });

  it("offers Clear filters in the panel only while People or Budget is on", async () => {
    const { unmount } = render(<DiscoverFilterMenu {...noFilters} />);
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("menuitem", { name: "Clear filters" })).not.toBeInTheDocument();
    unmount();

    render(<DiscoverFilterMenu {...noFilters} spend="low" />);
    await userEvent.click(screen.getByRole("button", { name: "Filters, 1 active" }));
    expect(screen.getByRole("menuitem", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover",
    );
  });

  it("moves with the arrow keys across both groups and closes with Escape", async () => {
    render(<DiscoverFilterMenu {...noFilters} />);
    const button = screen.getByRole("button", { name: "Filters" });

    await userEvent.click(button);
    expect(screen.getByRole("menuitemradio", { name: "Any group size" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("menuitemradio", { name: "Solo" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("menuitemradio", { name: /^Premium/ })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Any group size" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitemradio", { name: /^Premium/ })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("menuitemradio", { name: "Any group size" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("opens with the arrow keys, links the panel to the button and closes on outside click", async () => {
    render(
      <div>
        <DiscoverFilterMenu {...noFilters} />
        <p>Elsewhere</p>
      </div>,
    );
    const button = screen.getByRole("button", { name: "Filters" });
    button.focus();

    await userEvent.keyboard("{ArrowUp}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button.getAttribute("aria-controls")).toBe(screen.getByRole("menu").id);
    expect(screen.getByRole("menuitemradio", { name: /^Premium/ })).toHaveFocus();

    await userEvent.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // The button toggles the panel too.
    await userEvent.click(button);
    expect(screen.getByRole("menu")).toBeVisible();
    await userEvent.click(button);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes the panel when an option is chosen", async () => {
    render(<DiscoverFilterMenu {...noFilters} />);
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    // jsdom does not navigate; the click still closes the panel, as the page reloads in a browser.
    await userEvent.click(screen.getByRole("menuitemradio", { name: /^Premium/ }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("removes the people or budget filter one at a time", () => {
    render(<PublicPlanFilters {...noFilters} people="3-5" spend="low" sort="likes" />);

    expect(screen.getByRole("link", { name: "Remove people filter 3–5 people" })).toHaveAttribute(
      "href",
      "/discover?spend=low&sort=likes",
    );
    expect(screen.getByRole("link", { name: "Remove budget filter Budget" })).toHaveAttribute(
      "href",
      "/discover?people=3-5&sort=likes",
    );
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover?sort=likes",
    );
  });

  it("keeps people and spend when another filter is removed", () => {
    render(
      <PublicPlanFilters query="" destination="Kyoto" durationDays="" people="1" spend="medium" />,
    );
    expect(screen.getByRole("link", { name: "Remove destination filter Kyoto" })).toHaveAttribute(
      "href",
      "/discover?people=1&spend=medium",
    );
    expect(screen.getByRole("link", { name: "Remove people filter Solo" })).toBeVisible();
  });

  it("counts people and budget as active filters", () => {
    expect(hasActiveDiscoverFilters(noFilters)).toBe(false);
    expect(hasActiveDiscoverFilters({ ...noFilters, people: "2" })).toBe(true);
    expect(hasActiveDiscoverFilters({ ...noFilters, spend: "high" })).toBe(true);
  });

  it("keeps people and spend when the visitor searches or picks a suggestion", () => {
    const { unmount } = render(
      <DiscoverHero query="" suggestions={["Hue"]} people="6+" spend="low" />,
    );
    const search = screen.getByRole("search");
    expect(search.querySelector('input[type="hidden"][name="people"]')).toHaveValue("6+");
    expect(search.querySelector('input[type="hidden"][name="spend"]')).toHaveValue("low");
    expect(screen.getByRole("link", { name: "Hue" })).toHaveAttribute(
      "href",
      "/discover?q=Hue&people=6%2B&spend=low",
    );
    unmount();

    render(<DiscoverHero query="" />);
    expect(document.querySelectorAll('input[type="hidden"]')).toHaveLength(0);
  });

  it("no longer renders filter chips under the search", () => {
    render(<DiscoverHero query="" suggestions={["Hue"]} people="2" />);
    expect(screen.queryByRole("group", { name: "People" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Budget" })).not.toBeInTheDocument();
  });

  it("shows group size and only the spend tier on the card", () => {
    const { unmount } = render(
      <PublicPlanCard
        plan={{
          ...publicPlan,
          groupSize: 4,
          spend: { tier: "MEDIUM", currency: "VND", total: "18400000", perPersonPerDay: "1234567" },
        }}
        referenceDate="2026-09-26T00:00:00.000Z"
      />,
    );
    expect(screen.getByText("4 people")).toBeVisible();
    expect(screen.getByText("Mid-range")).toBeVisible();
    expect(screen.queryByText(/per person|₫1.2M/)).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountPeopleOnly } = render(
      <PublicPlanCard plan={{ ...publicPlan, groupSize: 4 }} referenceDate="2026-09-26" />,
    );
    expect(screen.getByText("4 people")).toBeVisible();
    expect(screen.queryByText(/per person\/day/)).not.toBeInTheDocument();
    unmountPeopleOnly();

    // A plan without a source Trip and without spend shows neither.
    render(<PublicPlanCard plan={publicPlan} referenceDate="2026-09-26" />);
    expect(screen.queryByText(/\d (people|person)/)).not.toBeInTheDocument();
  });

  it("explains the empty result of a people or budget filter", () => {
    const { unmount } = render(
      <LatestPlansSection
        plans={[]}
        referenceDate="2026-09-26T00:00:00.000Z"
        hasActiveFilters
        budgetFilterActive
      />,
    );
    expect(screen.getByRole("heading", { name: "No matching itineraries" })).toBeVisible();
    expect(
      screen.getByText(
        "No plans match these filters yet. Plans published before December 2026 have no budget until their owner republishes.",
      ),
    ).toBeVisible();
    unmount();

    render(
      <LatestPlansSection
        plans={[]}
        referenceDate="2026-09-26T00:00:00.000Z"
        hasActiveFilters
        peopleFilterActive
      />,
    );
    expect(screen.getByText("No plans match these filters yet.")).toBeVisible();
  });
});

describe("Discover in Vietnamese (Wave J)", () => {
  const spendPlan: PublicPlanListItemDto = {
    ...publicPlan,
    groupSize: 4,
    spend: { tier: "MEDIUM", currency: "VND", total: "18400000", perPersonPerDay: "1234567" },
    engagement: { likeCount: 1200, viewCount: 3, commentCount: 1, cloneCount: 2 },
  };

  it("translates the hero, chips, active filters, cards, list and callout", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <DiscoverHero locale="vi" query="" suggestions={["Đà Nẵng"]} planDraftEnabled />
        <PublicPlanFilters
          locale="vi"
          query=""
          destination="Huế"
          durationDays="3"
          people="3-5"
          spend="low"
        />
        <LatestPlansSection
          locale="vi"
          plans={[spendPlan]}
          referenceDate="2026-09-25T00:00:00.000Z"
          nextHref="/discover?cursor=c"
          sort="likes"
          sortHrefs={{ newest: "/discover", likes: "/discover?sort=likes" }}
          filtersMenu={
            <DiscoverFilterMenu locale="vi" query="" destination="" durationDays="" people="2" />
          }
        />
        <DiscoverCreatorCallout locale="vi" />
      </LocaleProvider>,
    );

    expect(screen.getByRole("heading", { name: "Đi đâu tiếp đây?" })).toBeVisible();
    expect(screen.getByPlaceholderText("Tìm một điểm đến")).toBeVisible();
    expect(screen.getByRole("button", { name: "Tìm" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Lên lịch trình với AI/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Bộ lọc, 1 đang bật" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Bỏ lọc số người 3–5 người" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Bỏ lọc chi phí Tiết kiệm" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Bỏ lọc 3 ngày" })).toHaveTextContent("3 ngày");
    expect(screen.getByRole("heading", { name: "Lịch trình được thích nhiều nhất" })).toBeVisible();
    expect(screen.getByText("4 ngày")).toBeVisible();
    expect(screen.getByText("Hôm qua")).toBeVisible();
    expect(screen.getByText("4 người")).toBeVisible();
    expect(screen.queryByText("người/ngày", { exact: false })).not.toBeInTheDocument();
    expect(screen.getByText("1200 lượt thích")).toBeInTheDocument();
    expect(screen.getByText(/^1,2\sN$/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sắp xếp lịch trình, hiện tại: Được thích nhiều nhất" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Thêm thao tác cho Kyoto Cultural Escape" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /Xem thêm lịch trình/ })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Bạn có lịch trình đáng chia sẻ?" })).toBeVisible();
    expect(
      findEnglishLeft(container, [exploreMessages, communityMessages], ["people", "likes"]),
    ).toEqual([]);
  });

  it("translates the Filters panel, its options and the clear link", async () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <DiscoverFilterMenu locale="vi" query="" destination="" durationDays="" people="3-5" />
      </LocaleProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Bộ lọc, 1 đang bật" }));
    const menu = screen.getByRole("menu", { name: "Lọc lịch trình" });
    expect(within(menu).getByRole("group", { name: "Số người" })).toBeVisible();
    expect(within(menu).getByRole("group", { name: "Mức chi" })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: "Mọi số người" })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: "Một mình" })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: "3–5 người" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByRole("menuitemradio", { name: "Mọi mức chi phí" })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: /^Tiết kiệm/ })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: /^Tầm trung/ })).toBeVisible();
    expect(within(menu).getByRole("menuitemradio", { name: /^Cao cấp/ })).toBeVisible();
    expect(within(menu).getByRole("menuitem", { name: "Xóa bộ lọc" })).toBeVisible();
    expect(findEnglishLeft(container, [exploreMessages], ["people"])).toEqual([]);
  });

  it("translates the empty states", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <LatestPlansSection
          locale="vi"
          plans={[]}
          referenceDate="2026-09-26T00:00:00.000Z"
          hasActiveFilters
          budgetFilterActive
        />
        <LatestPlansSection locale="vi" plans={[]} referenceDate="2026-09-26T00:00:00.000Z" />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Không có lịch trình phù hợp" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Xóa bộ lọc" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Chưa có lịch trình nào được chia sẻ" }),
    ).toBeVisible();
    expect(findEnglishLeft(container, [exploreMessages])).toEqual([]);
  });
});
