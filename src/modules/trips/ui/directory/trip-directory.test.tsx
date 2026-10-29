import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  EmptyTrips,
  formatTripDates,
  TripRow,
  TripsPlanWithAiLink,
  type TripListItem,
} from "@/modules/trips/ui/directory/trip-directory";
import { coverImagePath } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";

const trip: TripListItem = {
  id: "trip-1",
  name: "Đà Nẵng – Hội An",
  description: null,
  destination: "Hội An",
  startDate: "2027-03-24",
  endDate: "2027-03-26",
  currency: "VND",
  planMode: "EDIT",
  role: "OWNER",
  coverKey: null,
};

function pathOf(image: Element | null | undefined) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

describe("formatTripDates", () => {
  it("keeps same-month dates compact", () => {
    expect(formatTripDates("2027-03-24", "2027-03-26")).toBe("24–26 Mar 2027");
  });

  it("includes both years when a trip crosses New Year", () => {
    expect(formatTripDates("2027-12-31", "2028-01-02")).toBe("31 Dec 2027 – 2 Jan 2028");
  });
});

describe("TripRow", () => {
  it("shows a decorative destination mark next to the destination text", () => {
    render(
      <ul>
        <TripRow trip={trip} referenceDate="2027-03-01" />
      </ul>,
    );

    const link = screen.getByRole("link", { name: "Open trip Đà Nẵng – Hội An" });
    const mark = link.querySelector("[data-tone]");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveTextContent("");
    expect(mark?.querySelector("img")?.getAttribute("src")).toContain(
      destinationCoverSrc("Hội An"),
    );
    expect(screen.getByText("Hội An")).toBeVisible();
  });

  it("shows the chosen cover as a decorative 800 thumbnail in the fixed square frame", () => {
    render(
      <ul>
        <TripRow trip={{ ...trip, coverKey: "hoian-lantern" }} referenceDate="2027-03-01" />
      </ul>,
    );

    const link = screen.getByRole("link", { name: "Open trip Đà Nẵng – Hội An" });
    const cover = link.querySelector("[data-cover-key='hoian-lantern']");
    expect(cover).toHaveAttribute("aria-hidden", "true");
    expect(cover).toHaveClass("size-[74px]", "sm:size-[88px]");
    expect(pathOf(cover?.querySelector("img"))).toBe(coverImagePath("hoian-lantern", 800));
    expect(cover?.querySelector("img")).toHaveAttribute("alt", "");

    // Until the photo files exist the request fails: the marble takes the same frame.
    fireEvent.error(cover!.querySelector("img")!);
    expect(cover).toHaveAttribute("data-cover-state", "fallback");
    expect(cover).toHaveClass("size-[74px]", "sm:size-[88px]");
    expect(pathOf(cover?.querySelector("[data-tone] img"))).toBe(destinationCoverSrc("Hội An"));
  });
});

describe("EmptyTrips", () => {
  it("offers Plan with AI only when the feature is enabled (AI-01)", () => {
    const { unmount } = render(<EmptyTrips createHref="/trips/new" />);
    expect(screen.getByRole("link", { name: "Start a trip" })).toHaveAttribute(
      "href",
      "/trips/new",
    );
    expect(screen.queryByRole("link", { name: "Plan with AI" })).not.toBeInTheDocument();
    unmount();

    render(<EmptyTrips createHref="/trips/new" planDraftEnabled />);
    expect(screen.getByRole("link", { name: "Plan with AI" })).toHaveAttribute(
      "href",
      "/trips/new/draft",
    );
  });
});

describe("TripsPlanWithAiLink", () => {
  it("links to the AI draft from the My Trips header only when the feature is enabled (wave A)", () => {
    const { container, unmount } = render(<TripsPlanWithAiLink />);
    expect(container).toBeEmptyDOMElement();
    unmount();

    render(<TripsPlanWithAiLink planDraftEnabled />);
    expect(screen.getByRole("link", { name: "Plan with AI" })).toHaveAttribute(
      "href",
      "/trips/new/draft",
    );
  });
});
