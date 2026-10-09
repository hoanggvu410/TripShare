import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublicPlanDetail } from "@/components/community/public-plan-detail";
import type { PublicPlanDetailDto } from "@/domain/public-plan/dto";

const plan: PublicPlanDetailDto = {
  id: "public-plan-1",
  title: "Four quiet days in Kyoto",
  description: "Temples, gardens and neighborhood walks at an easy pace.",
  destination: "Kyoto, Japan",
  durationDays: 2,
  author: { name: "Ari Traveler" },
  publishedAt: "2027-03-03T08:30:00.000Z",
  snapshot: {
    schemaVersion: 1,
    places: [
      {
        key: "place_1",
        name: "Fushimi Inari Taisha",
        address: "68 Fukakusa Yabunouchicho, Kyoto",
        latitude: 34.9671,
        longitude: 135.7727,
        category: "Temple",
      },
      {
        key: "place_2",
        name: "Philosopher's Path",
        address: null,
        latitude: 35.0267,
        longitude: 135.7982,
        category: null,
      },
    ],
    days: [
      {
        dayIndex: 1,
        notes: "Start before the morning crowds.",
        items: [
          {
            placeKey: "place_1",
            order: 0,
            startTime: "08:30",
            notes: "Walk through the lower torii gates.",
          },
        ],
      },
      { dayIndex: 2, notes: null, items: [] },
    ],
  },
};

describe("PublicPlanDetail", () => {
  it("renders allowlisted metadata and a relative-day itinerary", () => {
    render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(screen.getByRole("heading", { name: plan.title })).toBeVisible();
    expect(screen.getByText(plan.destination)).toBeVisible();
    expect(screen.getAllByText(plan.author.name)).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Day 1" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Day 2" })).toBeVisible();
    expect(screen.getByText("08:30")).toHaveAttribute("datetime", "08:30");
    expect(screen.getByText("No stops were published for this day.")).toBeVisible();
  });

  it("renders a read-only OpenStreetMap view and linked snapshot places", () => {
    render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(screen.getByTitle("Map of places in this public plan")).toHaveAttribute(
      "src",
      expect.stringContaining("openstreetmap.org/export/embed.html"),
    );
    const mappedPlaces = screen.getByRole("list", { name: "Mapped places" });
    expect(within(mappedPlaces).getAllByRole("link")).toHaveLength(2);
    expect(
      within(mappedPlaces).getByRole("link", { name: /Fushimi Inari Taisha/ }),
    ).toHaveAttribute("target", "_blank");
  });

  it("offers anonymous readers a safe login boundary without private workspace controls", () => {
    render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clone this Plan" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fpublic-plan-1",
    );
    expect(
      screen.queryByText(/expense|member|comment|realtime|liveblocks/i),
    ).not.toBeInTheDocument();
  });

  it("handles a valid snapshot without mapped places", () => {
    render(
      <PublicPlanDetail
        plan={{
          ...plan,
          durationDays: 1,
          snapshot: {
            schemaVersion: 1,
            places: [],
            days: [{ dayIndex: 1, notes: null, items: [] }],
          },
        }}
        isAuthenticated={false}
      />,
    );

    expect(screen.getByText("No mapped places in this plan")).toBeVisible();
    expect(screen.getByText("This public plan does not include any places yet.")).toBeVisible();
  });
});
