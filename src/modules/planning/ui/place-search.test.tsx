import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/planning/ui/place-map-loader", () => ({
  PlaceMapLoader: () => <div data-testid="place-map" />,
}));
vi.mock("@/modules/planning/ui/realtime-plan-boundary", () => ({
  RealtimePlanBoundary: () => <div data-testid="realtime-plan" />,
}));

import {
  PLACE_SEARCH_DEBOUNCE_MS,
  PLACE_SEARCH_MESSAGES,
  PlaceSearch,
} from "@/modules/planning/ui/place-search";
import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import type { PlaceDto, PlaceSearchResultDto } from "@/modules/planning/domain/dto";

const dragonBridge: PlaceSearchResultDto = {
  name: "Cầu Rồng",
  address: "Nguyễn Văn Linh, Hải Châu, Đà Nẵng, Việt Nam",
  latitude: 16.0611,
  longitude: 108.2272,
  category: "bridge",
};
const hanMarket: PlaceSearchResultDto = {
  name: "Chợ Hàn",
  address: null,
  latitude: 16.06789,
  longitude: 108.224113,
  category: null,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requestedUrl(fetchMock: ReturnType<typeof vi.fn>, call = 0) {
  return new URL(String(fetchMock.mock.calls[call][0]), "http://localhost");
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function type(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

describe("PlaceSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not search with fewer than 3 characters", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ results: [dragonBridge] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);

    type(screen.getByRole("combobox", { name: "Search for a place" }), "  Cầ ");
    await advance(PLACE_SEARCH_DEBOUNCE_MS * 3);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("debounces several keystrokes into one request without a bias when none is given", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ results: [dragonBridge] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);
    const input = screen.getByRole("combobox");

    type(input, "Cầu");
    await advance(200);
    type(input, "Cầu R");
    await advance(200);
    type(input, "Cầu Rồng");
    await advance(PLACE_SEARCH_DEBOUNCE_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = requestedUrl(fetchMock);
    expect(url.pathname).toBe("/api/v1/trips/trip-1/place-search");
    expect(url.searchParams.get("q")).toBe("Cầu Rồng");
    expect(url.searchParams.has("lat")).toBe(false);
    expect(url.searchParams.has("lon")).toBe(false);
    expect(screen.getByRole("option", { name: /Cầu Rồng/ })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "LocationIQ.com", hidden: true }).parentElement,
    ).toHaveTextContent("Search by Photon and LocationIQ.com · © OpenStreetMap contributors");
  });

  it("sends the bias as lat and lon", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <PlaceSearch
        tripId="trip-1"
        bias={{ latitude: 16.054412345, longitude: 108.246187654 }}
        onSelect={vi.fn()}
      />,
    );

    type(screen.getByRole("combobox"), "My Khe");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);

    const url = requestedUrl(fetchMock);
    expect(url.searchParams.get("lat")).toBe("16.0544");
    expect(url.searchParams.get("lon")).toBe("108.2462");
    expect(screen.getByRole("status")).toHaveTextContent(PLACE_SEARCH_MESSAGES.empty);
  });

  it("aborts the earlier request when the text changes and ignores its late response", async () => {
    const signals: AbortSignal[] = [];
    let resolveFirst: (response: Response) => void = () => {};
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      signals.push(init!.signal!);
      if (signals.length === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(jsonResponse({ results: [hanMarket] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);
    const input = screen.getByRole("combobox");

    type(input, "Cầu Rồng");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);
    expect(screen.getByRole("status")).toHaveTextContent(PLACE_SEARCH_MESSAGES.searching);
    type(input, "Chợ Hàn");

    expect(signals[0].aborted).toBe(true);
    await advance(PLACE_SEARCH_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals[1].aborted).toBe(false);

    await act(async () => {
      resolveFirst(jsonResponse({ results: [dragonBridge] }));
    });
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Chợ Hàn");
  });

  it("chooses a suggestion with the arrow keys and Enter without submitting a form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [dragonBridge, hanMarket] })),
    );
    const onSelect = vi.fn();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PlaceSearch tripId="trip-1" onSelect={onSelect} />
      </form>,
    );
    const input = screen.getByRole("combobox");

    type(input, "Đà Nẵng");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    expect(input).not.toHaveAttribute("aria-activedescendant");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    const [first, second] = screen.getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    expect(first).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", first.id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", second.id);

    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(hanMarket);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input).toHaveValue("Chợ Hàn");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("selects a suggestion by click", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [dragonBridge, hanMarket] })),
    );
    const onSelect = vi.fn();
    render(<PlaceSearch tripId="trip-1" onSelect={onSelect} />);

    type(screen.getByRole("combobox"), "Đà Nẵng");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);
    fireEvent.click(screen.getByRole("option", { name: /Cầu Rồng/ }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(dragonBridge);
  });

  it("closes the list with Escape and reopens it with ArrowDown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [dragonBridge] })),
    );
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);
    const input = screen.getByRole("combobox");

    type(input, "Cầu Rồng");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-activedescendant", screen.getByRole("option").id);
  });

  it("shows the fallback message when search is unavailable (503)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { code: "GEOCODING_UNAVAILABLE", message: "Unavailable" } }, 503),
      ),
    );
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);

    type(screen.getByRole("combobox"), "Hội An");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);

    expect(screen.getByRole("status")).toHaveTextContent(PLACE_SEARCH_MESSAGES.unavailable);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("treats a network failure like an unavailable search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    render(<PlaceSearch tripId="trip-1" onSelect={vi.fn()} />);

    type(screen.getByRole("combobox"), "Hội An");
    await advance(PLACE_SEARCH_DEBOUNCE_MS);

    expect(screen.getByRole("status")).toHaveTextContent(PLACE_SEARCH_MESSAGES.unavailable);
  });
});

describe("PlanPlaceWorkspace place search", () => {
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
  const second: PlaceDto = { ...place, id: "place-2", latitude: 16.0771, longitude: 108.1261 };
  const props = {
    tripId: "trip-1",
    currentUserId: "user-1",
    initialAccess: { currentUserRole: "OWNER" as const, planMode: "EDIT" as const },
    initialPlaces: [place, second],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fills the add-Place form from the chosen suggestion, biased to the places' centroid", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("/place-search")
        ? jsonResponse({ results: [dragonBridge, hanMarket] })
        : jsonResponse([]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PlanPlaceWorkspace {...props} />);

    await user.click(screen.getByRole("button", { name: "Add place" }));
    const dialog = await screen.findByRole("dialog");
    const search = within(dialog).getByRole("combobox", { name: "Search for a place" });
    expect(search).toHaveFocus();

    await user.type(search, "Cầu Rồng");
    await within(dialog).findByRole("option", { name: /Cầu Rồng/ });
    const searchCalls = fetchMock.mock.calls.filter(([url]) => url.includes("/place-search"));
    expect(searchCalls).toHaveLength(1);
    const url = new URL(searchCalls[0][0], "http://localhost");
    expect(url.searchParams.get("lat")).toBe("15.9771");
    expect(url.searchParams.get("lon")).toBe("108.2261");

    await user.keyboard("{ArrowDown}{Enter}");

    expect(within(dialog).getByLabelText("Place name")).toHaveValue("Cầu Rồng");
    expect(within(dialog).getByLabelText("Address")).toHaveValue(dragonBridge.address);
    expect(within(dialog).getByLabelText("Place type")).toHaveValue("bridge");
    expect(within(dialog).getByLabelText("Latitude")).toHaveValue(16.0611);
    expect(within(dialog).getByLabelText("Longitude")).toHaveValue(108.2272);

    // The user can still edit the filled fields before saving.
    await user.clear(within(dialog).getByLabelText("Place type"));
    await user.type(within(dialog).getByLabelText("Place type"), "landmark");
    expect(within(dialog).getByLabelText("Place type")).toHaveValue("landmark");
  });

  it("closes the suggestions on the first Escape and the sheet on the second", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [dragonBridge] })),
    );
    const user = userEvent.setup();
    render(<PlanPlaceWorkspace {...props} />);

    await user.click(screen.getByRole("button", { name: "Add place" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("combobox"), "Cầu Rồng");
    await within(dialog).findByRole("listbox");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows search only when creating a place, not when editing one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse([])),
    );
    const user = userEvent.setup();
    render(<PlanPlaceWorkspace {...props} initialPlaces={[place]} />);

    await user.click(
      within(screen.getByRole("region", { name: "Saved places" })).getByRole("button", {
        name: /^1\s*Chùa Cầu/,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Edit" }));

    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Place name")).toHaveFocus();
  });

  it("offers no place creation, and so no search, to a member in view-only mode", () => {
    render(
      <PlanPlaceWorkspace
        {...props}
        initialAccess={{ currentUserRole: "MEMBER", planMode: "VIEW" }}
      />,
    );

    expect(screen.queryByRole("button", { name: "Add place" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
