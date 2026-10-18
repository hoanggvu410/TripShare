import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/planning/ui/place-map-loader", () => ({
  PlaceMapLoader: () => <div data-testid="place-map" />,
}));
vi.mock("@/modules/planning/ui/realtime-plan-boundary", () => ({
  RealtimePlanBoundary: () => <div data-testid="realtime-plan" />,
}));

import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import type { CommentDto, PlaceDto } from "@/modules/planning/domain/dto";

const place: PlaceDto = {
  id: "place-1",
  tripId: "trip-1",
  name: "Chùa Cầu",
  address: null,
  category: null,
  latitude: 15.8771,
  longitude: 108.3261,
  addedBy: "user-1",
  createdAt: "2026-10-01T00:00:00.000Z",
};

const props = {
  tripId: "trip-1",
  currentUserId: "user-1",
  initialAccess: { currentUserRole: "OWNER" as const, planMode: "EDIT" as const },
  initialPlaces: [place],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PlanPlaceWorkspace", () => {
  it("counts one saved place in the singular", () => {
    render(<PlanPlaceWorkspace {...props} />);

    expect(screen.getByText("1 saved place")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Saved places" })).getByText("1 place"),
    ).toBeInTheDocument();
  });

  it("announces a comment author once next to their avatar", async () => {
    const comment: CommentDto = {
      id: "comment-1",
      placeId: place.id,
      userId: "user-2",
      content: "Đi sớm cho mát.",
      rating: null,
      createdAt: "2026-10-17T02:00:00.000Z",
      author: { userId: "user-2", name: "Minh Tran", image: null },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([comment]), { status: 200 })),
    );
    const user = userEvent.setup();
    render(<PlanPlaceWorkspace {...props} />);

    await user.click(
      within(screen.getByRole("region", { name: "Saved places" })).getByRole("button", {
        name: /Chùa Cầu/,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Đi sớm cho mát.")).toBeInTheDocument();
    expect(within(dialog).getByText("Minh Tran", { selector: "p" })).toBeInTheDocument();
    expect(within(dialog).getByTitle("Minh Tran")).toHaveAttribute("aria-hidden", "true");
  });
});
