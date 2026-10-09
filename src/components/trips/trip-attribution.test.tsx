import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TripAttribution } from "@/components/trips/trip-attribution";

const attribution = {
  publicPlanId: "public-plan/one",
  authorName: "Ari Traveler",
  publicLinkAvailable: true,
};

describe("TripAttribution", () => {
  it("links to a source that is still publicly available", () => {
    render(<TripAttribution attribution={attribution} />);

    expect(screen.getByText("Originally published by Ari Traveler")).toBeVisible();
    expect(screen.getByRole("link", { name: "View original plan" })).toHaveAttribute(
      "href",
      "/plans/public-plan%2Fone",
    );
  });

  it("keeps the author snapshot without exposing a link when the source is hidden", () => {
    render(<TripAttribution attribution={{ ...attribution, publicLinkAvailable: false }} />);

    expect(screen.getByText("Originally published by Ari Traveler")).toBeVisible();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders nothing for a directly created Trip", () => {
    const { container } = render(<TripAttribution attribution={null} />);

    expect(container).toBeEmptyDOMElement();
  });
});
