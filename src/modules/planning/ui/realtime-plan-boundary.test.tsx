import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RealtimePlanBoundary,
  SLOW_CONNECT_MS,
} from "@/modules/planning/ui/realtime-plan-boundary";

vi.mock("@liveblocks/client", () => ({ createClient: vi.fn() }));
vi.mock("@liveblocks/yjs", () => ({ getYjsProviderForRoom: vi.fn() }));

const props = {
  tripId: "trip-1",
  places: [],
  onPlaceSelect: vi.fn(),
  onRouteChange: vi.fn(),
};

afterEach(() => {
  vi.unstubAllGlobals();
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
});
