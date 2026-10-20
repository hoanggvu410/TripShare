import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatTripDates, TripRow } from "@/modules/trips/ui/directory/trip-directory";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";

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
        <TripRow
          trip={{
            id: "trip-1",
            name: "Đà Nẵng – Hội An",
            description: null,
            destination: "Hội An",
            startDate: "2027-03-24",
            endDate: "2027-03-26",
            currency: "VND",
            planMode: "EDIT",
            role: "OWNER",
          }}
          referenceDate="2027-03-01"
        />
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
});
