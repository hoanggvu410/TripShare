import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createClient } from "@liveblocks/client";
import { getYjsProviderForRoom } from "@liveblocks/yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeStateAsUpdate } from "yjs";

import {
  RealtimePlanBoundary,
  SLOW_CONNECT_MS,
} from "@/modules/planning/ui/realtime-plan-boundary";
import {
  decodePlanDocument,
  decodePlanSnapshot,
  encodePlanDocument,
} from "@/modules/collaboration/domain/yjs-document";
import { setPlanDayNotes } from "@/modules/planning/domain/yjs-mutations";
import type { ItineraryDto, PlaceDto } from "@/modules/planning/domain/dto";

vi.mock("@liveblocks/client", () => ({ createClient: vi.fn() }));
vi.mock("@liveblocks/yjs", () => ({ getYjsProviderForRoom: vi.fn() }));

const props = {
  tripId: "trip-1",
  places: [],
  onPlaceSelect: vi.fn(),
  onRouteChange: vi.fn(),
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

/**
 * A realtime room whose status the test drives. Its plan has one day with one place, and the
 * provider reports the document as synced only when the test sets `provider.synced`.
 */
function mockRealtimeRoom() {
  const statusListeners: Array<(status: string) => void> = [];
  const document = decodePlanDocument(
    encodePlanDocument({
      schemaVersion: 1,
      days: [
        {
          id: "day-1",
          dayIndex: 1,
          date: "2026-11-12",
          items: [{ id: "item-1", placeId: place.id, order: 0 }],
        },
      ],
    }),
  );
  const errorListeners: Array<(error: { context: { code: number } }) => void> = [];
  const room = { document };
  const provider = { synced: false, getYDoc: () => room.document, destroy: vi.fn() };
  vi.mocked(createClient).mockReturnValue({
    enterRoom: () => ({
      room: {
        subscribe: (event: string, listener: (value: never) => void) => {
          const listeners: Array<(value: never) => void> =
            event === "status" ? statusListeners : errorListeners;
          listeners.push(listener);
          return () => {
            listeners.splice(listeners.indexOf(listener), 1);
          };
        },
        getStatus: () => "connected",
        getSelf: () => ({ canWrite: true }),
        getOthers: () => [],
      },
      leave: () => {},
    }),
  } as unknown as ReturnType<typeof createClient>);
  vi.mocked(getYjsProviderForRoom).mockReturnValue(
    provider as unknown as ReturnType<typeof getYjsProviderForRoom>,
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ token: "token" }), { status: 200 })),
  );
  return {
    provider,
    room,
    /** The server recreates the room, as it does when a date change shortens the trip. */
    recreate: async (next: typeof document) => {
      room.document = next;
      act(() => [...errorListeners].forEach((listener) => listener({ context: { code: 4006 } })));
      await waitFor(() => expect(statusListeners).toHaveLength(1));
      act(() => statusListeners.forEach((listener) => listener("connected")));
    },
    entered: () => waitFor(() => expect(statusListeners).toHaveLength(1)),
    emitStatus: (status: string) =>
      act(() => statusListeners.forEach((listener) => listener(status))),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(createClient).mockReset();
  vi.mocked(getYjsProviderForRoom).mockReset();
});

describe("RealtimePlanBoundary", () => {
  it("shows one connecting status and a skeleton while the first connection is pending", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    render(<RealtimePlanBoundary {...props} />);

    expect(screen.getAllByText("Connecting…")).toHaveLength(1);
    expect(screen.getByTestId("plan-days-skeleton")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
  });

  it("offers Reconnect when the first connection stays pending for too long", () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise(() => {})),
      );
      render(<RealtimePlanBoundary {...props} />);
      expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(SLOW_CONNECT_MS);
      });

      expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
      expect(screen.getByTestId("plan-days-skeleton")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("restarts the attempt from Reconnect with a fresh connecting state", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<RealtimePlanBoundary {...props} />);

    await user.click(await screen.findByRole("button", { name: "Reconnect" }));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Connecting…")).toHaveLength(1);
    expect(screen.getByTestId("plan-days-skeleton")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
  });

  it("offers Reconnect next to the status once the connection fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    render(<RealtimePlanBoundary {...props} />);

    expect(await screen.findByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getAllByText("Collaborative connection was interrupted.")).toHaveLength(1);
    expect(screen.queryByTestId("plan-days-skeleton")).not.toBeInTheDocument();
  });

  it("keeps the skeleton while a connected room is still loading the first plan", async () => {
    const room = mockRealtimeRoom();
    render(<RealtimePlanBoundary {...props} />);
    await room.entered();

    room.emitStatus("connected");

    expect(screen.getByRole("status")).toHaveTextContent("Connected");
    expect(screen.getByTestId("plan-days-skeleton")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
  });

  it("shows the synced plan with singular counts for one person and one place", async () => {
    const room = mockRealtimeRoom();
    render(<RealtimePlanBoundary {...props} places={[place]} />);
    await room.entered();

    room.emitStatus("connected");
    room.provider.synced = true;

    expect(await screen.findByText("1 person online")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-days-skeleton")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
    expect(screen.getAllByText("1 place")).toHaveLength(2);
  });

  it("forwards Add a new place… from the live plan with the day that asked", async () => {
    const room = mockRealtimeRoom();
    const onRequestNewPlace = vi.fn();
    const user = userEvent.setup();
    render(
      <RealtimePlanBoundary {...props} places={[place]} onRequestNewPlace={onRequestNewPlace} />,
    );
    await room.entered();
    room.emitStatus("connected");
    room.provider.synced = true;

    await user.click(await screen.findByRole("combobox", { name: "Add a place to Day 1" }));
    await user.click(screen.getByRole("option", { name: "Add a new place…" }));
    expect(onRequestNewPlace).toHaveBeenCalledWith("day-1");
    expect(screen.getByRole("button", { name: "Edit Chùa Cầu" })).toBeInTheDocument();
  });

  describe("text not saved yet when the plan reconnects", () => {
    /** A plan with one place on Day 1 and an empty Day 2. */
    const plan = (days = 2, firstNote?: string) =>
      decodePlanDocument(
        encodePlanDocument({
          schemaVersion: 1,
          days: [
            {
              id: "day-1",
              dayIndex: 1,
              date: "2026-11-12",
              notes: firstNote,
              items: [{ id: "item-1", placeId: place.id, order: 0 }],
            },
            { id: "day-2", dayIndex: 2, date: "2026-11-13", items: [] },
          ].slice(0, days),
        }),
      );
    /** The note saved for a day in a document. */
    const savedNote = (document: ReturnType<typeof plan>, dayIndex: number) =>
      decodePlanSnapshot(encodeStateAsUpdate(document)).days[dayIndex - 1].notes;

    /** Opens the plan and waits until it can be edited. */
    async function openPlan() {
      const room = mockRealtimeRoom();
      room.room.document = plan();
      render(<RealtimePlanBoundary {...props} places={[place]} />);
      await room.entered();
      room.emitStatus("connected");
      room.provider.synced = true;
      await screen.findByText("1 person online");
      return room;
    }

    it("saves the note being typed after a dropped connection, on the same day", async () => {
      const user = userEvent.setup();
      const room = await openPlan();
      await user.click(screen.getByRole("button", { name: /^Day 2/ }));
      await user.type(screen.getByLabelText("Notes for this day"), "Bring cash");
      expect(savedNote(room.room.document, 2)).toBeNull();

      room.emitStatus("reconnecting");
      expect(screen.getByRole("status")).toHaveTextContent("Reconnecting");
      room.emitStatus("connected");

      await waitFor(() => expect(savedNote(room.room.document, 2)).toBe("Bring cash"));
      expect(screen.getByRole("button", { name: /^Day 2/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByLabelText("Notes for this day")).toHaveValue("Bring cash");
    });

    it("saves the typed note into a recreated room", async () => {
      const user = userEvent.setup();
      const room = await openPlan();
      await user.type(screen.getByLabelText("Notes for this day"), "mine");
      const next = plan(1, "theirs");
      await room.recreate(next);

      await waitFor(() => expect(savedNote(next, 1)).toBe("theirs\nmine"));
      expect(screen.getByText(/The plan reloaded because its dates/)).toBeInTheDocument();
    });

    it("shows the typed note when its day is gone", async () => {
      const user = userEvent.setup();
      const room = await openPlan();
      await user.click(screen.getByRole("button", { name: /^Day 2/ }));
      await user.type(screen.getByLabelText("Notes for this day"), "Bring cash");
      await room.recreate(plan(1));

      expect(await screen.findByRole("alert")).toHaveTextContent("Your unsaved note: Bring cash");
    });

    it("keeps a stop's open Edit form", async () => {
      const user = userEvent.setup();
      const room = await openPlan();
      await user.click(screen.getByRole("button", { name: "Edit Chùa Cầu" }));
      await user.type(screen.getByRole("textbox", { name: "Note" }), "Go early");
      await room.recreate(plan());

      expect(await screen.findByRole("textbox", { name: "Note" })).toHaveValue("Go early");
    });

    it("keeps both notes when someone else saves the same day while typing", async () => {
      const user = userEvent.setup();
      const room = await openPlan();
      const field = screen.getByLabelText("Notes for this day");
      await user.type(field, "mine");
      act(() => setPlanDayNotes(room.room.document, "day-1", "theirs"));
      expect(field).toHaveValue("mine");
      await user.tab();

      expect(savedNote(room.room.document, 1)).toBe("theirs\nmine");
      expect(field).toHaveValue("theirs\nmine");
    });
  });

  describe("while connecting, the saved plan from the database (plan 36 G3)", () => {
    const itinerary: ItineraryDto = {
      tripId: "trip-1",
      planMode: "EDIT",
      days: [
        {
          id: "day-1",
          date: "2026-11-12",
          dayIndex: 1,
          notes: null,
          items: [{ id: "item-1", placeId: place.id, order: 0, startTime: "09:00", notes: null }],
        },
      ],
    };

    it("is shown read-only instead of the skeleton", () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise(() => {})),
      );
      render(<RealtimePlanBoundary {...props} places={[place]} initialItinerary={itinerary} />);

      expect(screen.getAllByText("Connecting…")).toHaveLength(1);
      expect(screen.queryByTestId("plan-days-skeleton")).not.toBeInTheDocument();
      expect(
        screen.getByText("Showing the saved plan. You can edit it once you are connected."),
      ).toBeInTheDocument();
      expect(screen.getByText("View only")).toBeInTheDocument();
      expect(screen.getAllByText("Chùa Cầu").length).toBeGreaterThan(0);
      // The same row as the live plan, read-only: the time shows, nothing can be edited.
      expect(screen.getByText("09:00")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    });

    it("gives way to the live plan once it is synced", async () => {
      const room = mockRealtimeRoom();
      render(<RealtimePlanBoundary {...props} places={[place]} initialItinerary={itinerary} />);
      await room.entered();
      room.emitStatus("connected");
      room.provider.synced = true;

      expect(await screen.findByText("1 person online")).toBeInTheDocument();
      expect(
        screen.queryByText("Showing the saved plan. You can edit it once you are connected."),
      ).not.toBeInTheDocument();
    });

    it("keeps the skeleton for a trip without saved days", () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise(() => {})),
      );
      render(<RealtimePlanBoundary {...props} initialItinerary={{ ...itinerary, days: [] }} />);
      expect(screen.getByTestId("plan-days-skeleton")).toBeInTheDocument();
    });
  });
});
