import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/planning/ui/place-map-loader", () => ({
  PlaceMapLoader: () => <div data-testid="place-map" />,
}));
// The boundary's latest props, so a test can play the plan's side of "Add a new place…".
const boundary = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/modules/planning/ui/realtime-plan-boundary", () => ({
  RealtimePlanBoundary: (props: Record<string, unknown>) => {
    boundary.props = props;
    return <div data-testid="realtime-plan" />;
  },
}));

import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import type { CommentDto, PlaceDto } from "@/modules/planning/domain/dto";
import type { PendingPlaceAddition } from "@/modules/planning/ui/collaborative-plan-workspace";

const boundaryProps = () =>
  boundary.props as {
    onRequestNewPlace: (dayId: string, itemId?: string) => void;
    pendingAddition: PendingPlaceAddition | null;
    onPendingAdditionHandled: () => void;
  };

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

  describe("Add a new place… from the plan (plan 38 I-D10)", () => {
    const created: PlaceDto = { ...place, id: "place-2", name: "Hội An Night Market" };

    async function fillAndSave(user: ReturnType<typeof userEvent.setup>) {
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Add place")).toBeInTheDocument();
      await user.type(within(dialog).getByLabelText("Place name"), created.name);
      await user.type(within(dialog).getByLabelText("Latitude"), "15.877");
      await user.type(within(dialog).getByLabelText("Longitude"), "108.326");
      await user.click(within(dialog).getByRole("button", { name: "Save place" }));
    }

    it("hands the created place to the day that asked, then closes the sheet", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(JSON.stringify(created), { status: 201 })),
      );
      const user = userEvent.setup();
      render(<PlanPlaceWorkspace {...props} />);

      act(() => boundaryProps().onRequestNewPlace("day-1", "item-1"));
      await fillAndSave(user);

      await waitFor(() =>
        expect(boundaryProps().pendingAddition).toEqual({
          dayId: "day-1",
          placeId: "place-2",
          itemId: "item-1",
        }),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("2 saved places")).toBeInTheDocument();

      act(() => boundaryProps().onPendingAdditionHandled());
      expect(boundaryProps().pendingAddition).toBeNull();
    });

    it("adds nothing when the sheet is closed without saving", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(JSON.stringify(created), { status: 201 })),
      );
      const user = userEvent.setup();
      render(<PlanPlaceWorkspace {...props} />);

      act(() => boundaryProps().onRequestNewPlace("day-1"));
      await user.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // A later, unrelated Add place does not land in that day.
      await user.click(screen.getByRole("button", { name: "Add place" }));
      await fillAndSave(user);
      expect(await screen.findByText("2 saved places")).toBeInTheDocument();
      expect(boundaryProps().pendingAddition).toBeNull();
    });
  });
});
