import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublicPlanDetail, TripNotes } from "@/modules/community/ui/detail/public-plan-detail";
import type { PublicPlanDetailDto } from "@/modules/community/domain/dto";
import { coverImagePath, getCover } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";

function pathOf(image: Element | null | undefined) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

const plan: PublicPlanDetailDto = {
  id: "public-plan-1",
  title: "Four quiet days in Kyoto",
  description: "Temples, gardens and neighborhood walks at an easy pace.",
  destination: "Kyoto, Japan",
  durationDays: 2,
  author: { name: "Ari Traveler" },
  publishedAt: "2027-03-03T08:30:00.000Z",
  coverKey: null,
  engagement: { likeCount: 0, viewCount: 0, commentCount: 0, cloneCount: 0 },
  likedByMe: null,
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
  it("shows a 1600 banner with the catalog alt text on top of the header", () => {
    render(
      <PublicPlanDetail plan={{ ...plan, coverKey: "mountain-temple" }} isAuthenticated={false} />,
    );

    const header = screen.getByRole("banner");
    const banner = header.querySelector("[data-cover-key]") as HTMLElement;
    expect(banner).toHaveAttribute("data-cover-key", "mountain-temple");
    const image = within(header).getByRole("img", { name: getCover("mountain-temple")!.alt });
    expect(pathOf(image)).toBe(coverImagePath("mountain-temple", 1600));
    expect(image).toHaveAttribute("loading", "eager");
    expect(within(header).getByRole("heading", { level: 1, name: plan.title })).toBeVisible();
  });

  it("keeps the banner frame with the marble when the cover file fails to load", () => {
    render(
      <PublicPlanDetail plan={{ ...plan, coverKey: "mountain-temple" }} isAuthenticated={false} />,
    );
    const banner = screen.getByRole("banner").querySelector("[data-cover-key]") as HTMLElement;
    const frameClasses = banner.className;

    fireEvent.error(banner.querySelector("img")!);

    expect(banner).toHaveAttribute("data-cover-state", "fallback");
    expect(banner.className).toBe(frameClasses);
    expect(banner).toHaveAttribute("aria-hidden", "true");
    expect(pathOf(banner.querySelector("[data-tone] img"))).toBe(
      destinationCoverSrc(plan.destination),
    );
  });

  it("keeps the plain header when the plan has no cover or an unknown key", () => {
    for (const coverKey of [null, "retired-cover"]) {
      const { unmount } = render(
        <PublicPlanDetail plan={{ ...plan, coverKey }} isAuthenticated={false} />,
      );
      const header = screen.getByRole("banner");
      expect(header.querySelector("[data-cover-state]")).toBeNull();
      expect(within(header).queryByRole("img")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("renders allowlisted metadata and a relative-day itinerary", () => {
    render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(screen.getByRole("heading", { name: plan.title })).toBeVisible();
    expect(screen.getByText(plan.destination)).toBeVisible();
    expect(screen.getAllByText(plan.author.name)).toHaveLength(2);
    expect(screen.getByTitle(plan.author.name)).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { name: "Day 1" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Day 2" })).toBeVisible();
    expect(screen.getByText("08:30")).toHaveAttribute("datetime", "08:30");
    expect(screen.getByText("Temple")).toBeVisible();
    expect(screen.getByText("No places shared")).toBeVisible();
  });

  it("renders a read-only map without the OpenStreetMap iframe and linked snapshot places", () => {
    const { container } = render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(container.querySelector("iframe")).toBeNull();
    const mappedPlaces = screen.getByRole("list", { name: "Places on the map" });
    expect(within(mappedPlaces).getAllByRole("link")).toHaveLength(2);
    expect(
      within(mappedPlaces).getByRole("link", { name: /Fushimi Inari Taisha/ }),
    ).toHaveAttribute("target", "_blank");
  });

  it("offers anonymous readers a safe login boundary without private workspace controls", () => {
    render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use this itinerary" })).toHaveAttribute(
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

    expect(screen.getByText("No places to show on the map")).toBeVisible();
    // The map's empty state covers it; the separate places grid was removed (UI-01-T9).
    expect(
      screen.queryByRole("heading", { name: "Places in this itinerary" }),
    ).not.toBeInTheDocument();
  });

  it("shows trip notes as a bullet list or plain text, and hides the section when absent (M9-F7)", () => {
    const { unmount } = render(
      <TripNotes notes={"- Bring cash" + String.fromCharCode(10) + "- Book early"} />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Bring cash",
      "Book early",
    ]);
    unmount();
    render(<TripNotes notes="Pack light" />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText("Pack light")).toBeVisible();
  });

  it("renders the Trip notes section only when the snapshot has notes", () => {
    const { unmount } = render(<PublicPlanDetail plan={plan} isAuthenticated={false} />);
    expect(screen.queryByRole("heading", { name: "Trip notes" })).not.toBeInTheDocument();
    unmount();
    render(
      <PublicPlanDetail
        plan={{ ...plan, snapshot: { ...plan.snapshot, notes: "Pack light" } }}
        isAuthenticated={false}
      />,
    );
    expect(screen.getByRole("heading", { name: "Trip notes" })).toBeVisible();
    expect(screen.getByText("Pack light")).toBeVisible();
  });
});
