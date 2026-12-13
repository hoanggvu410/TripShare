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
        name: /^1\s*Chùa Cầu/,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Đi sớm cho mát.")).toBeInTheDocument();
    expect(within(dialog).getByText("Minh Tran", { selector: "p" })).toBeInTheDocument();
    expect(within(dialog).getByTitle("Minh Tran")).toHaveAttribute("aria-hidden", "true");
  });

  describe("likes on saved places (plan 40 K2)", () => {
    const market: PlaceDto = { ...place, id: "place-2", name: "Chợ Hội An" };

    /** Giả lập API phiếu bầu theo URL và phương thức. */
    function stubVotes(voteResponse: () => Response) {
      const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/places/votes")) {
          return new Response(
            JSON.stringify({
              "place-2": { placeId: "place-2", count: 2, mine: false, voterIds: ["u2", "u3"] },
            }),
          );
        }
        if (url.endsWith("/vote") && init?.method) return voteResponse();
        return new Response("[]");
      });
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }

    it("shows the counts, likes a place and sorts the most liked first", async () => {
      const fetchMock = stubVotes(
        () =>
          new Response(
            JSON.stringify({ placeId: "place-1", count: 1, mine: true, voterIds: ["user-1"] }),
          ),
      );
      const user = userEvent.setup();
      render(<PlanPlaceWorkspace {...props} initialPlaces={[place, market]} />);
      const saved = screen.getByRole("region", { name: "Saved places" });

      const marketLike = await within(saved).findByRole("button", {
        name: "Like Chợ Hội An · 2 likes",
      });
      expect(marketLike).toHaveAttribute("aria-pressed", "false");

      await user.click(within(saved).getByRole("button", { name: "Like Chùa Cầu · 0 likes" }));
      const bridgeLike = await within(saved).findByRole("button", {
        name: "Like Chùa Cầu · 1 like",
      });
      expect(bridgeLike).toHaveAttribute("aria-pressed", "true");
      expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/places/place-1/vote", {
        method: "PUT",
      });

      await user.click(within(saved).getByRole("button", { name: "Most liked first" }));
      const order = within(saved)
        .getAllByRole("button", { name: /^\d\s*Ch/ })
        .map((button) => button.textContent);
      // Chợ Hội An (2 likes) first; it keeps marker number 2 from the map.
      expect(order[0]).toMatch(/^2\s*Chợ Hội An/);
      expect(order[1]).toMatch(/^1\s*Chùa Cầu/);
      expect(within(saved).getByRole("button", { name: "Most liked first" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("rolls a like back and says so when the server refuses it", async () => {
      stubVotes(
        () => new Response(JSON.stringify({ error: { code: "FORBIDDEN" } }), { status: 403 }),
      );
      const user = userEvent.setup();
      render(<PlanPlaceWorkspace {...props} />);
      const saved = screen.getByRole("region", { name: "Saved places" });

      await user.click(within(saved).getByRole("button", { name: "Like Chùa Cầu · 0 likes" }));

      expect(await within(saved).findByRole("status")).toHaveTextContent(
        "Couldn't save your like. Try again.",
      );
      expect(
        within(saved).getByRole("button", { name: "Like Chùa Cầu · 0 likes" }),
      ).toHaveAttribute("aria-pressed", "false");
    });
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
