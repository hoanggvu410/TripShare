import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  buildDiscoverHref,
  DiscoverHero,
  LatestPlansSection,
  PublicPlanCard,
  PublicPlanFilters,
} from "@/modules/community/ui/explore/discover";
import type { PublicPlanListItemDto } from "@/modules/community/domain/dto";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";

const publicPlan: PublicPlanListItemDto = {
  id: "kyoto-cultural-escape",
  title: "Kyoto Cultural Escape",
  description: "Temple mornings and neighborhood food stops across four thoughtful days.",
  destination: "Kyoto, Japan",
  durationDays: 4,
  author: { name: "Minh Le" },
  publishedAt: "2026-09-24T09:30:00.000Z",
  coverKey: null,
};

describe("Discover", () => {
  it("renders only public list metadata and the canonical detail link", () => {
    render(<PublicPlanCard plan={publicPlan} referenceDate="2026-09-26T00:00:00.000Z" />);

    expect(screen.getByRole("heading", { name: publicPlan.title })).toBeVisible();
    expect(screen.getByText(publicPlan.destination)).toBeVisible();
    expect(screen.getByText(`Shared by ${publicPlan.author.name}`)).toBeVisible();
    expect(screen.getByTitle(publicPlan.author.name)).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: publicPlan.title })).toHaveAttribute(
      "href",
      `/plans/${publicPlan.id}`,
    );
    expect(screen.queryByText(/likes|clones|favorite/i)).not.toBeInTheDocument();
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

  it("submits real search, destination and positive-duration fields", () => {
    render(<DiscoverHero query="temple" destination="Kyoto, Japan" durationDays="4" />);

    expect(screen.getByRole("heading", { level: 1, name: "Where to next?" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Search itineraries" })).toHaveValue("temple");
    expect(screen.getByRole("textbox", { name: "Destination" })).toHaveValue("Kyoto, Japan");
    expect(screen.getByRole("spinbutton", { name: "Days" })).toHaveAttribute("min", "1");
    expect(screen.getByRole("button", { name: "Search itineraries" })).toHaveAttribute(
      "type",
      "submit",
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
});
