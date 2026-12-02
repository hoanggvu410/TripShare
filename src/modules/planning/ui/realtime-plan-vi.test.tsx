import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@liveblocks/client", () => ({ createClient: vi.fn() }));
vi.mock("@liveblocks/yjs", () => ({ getYjsProviderForRoom: vi.fn() }));
const environment = vi.hoisted(() => ({ cartoBasemapsKey: "" }));
vi.mock("@/shared/env/public", () => ({ publicEnvironment: environment }));

import type { ItineraryDto, PlaceDto } from "@/modules/planning/domain/dto";
import { PlaceMapLoader } from "@/modules/planning/ui/place-map-loader";
import { RealtimePlanBoundary } from "@/modules/planning/ui/realtime-plan-boundary";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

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

const props = {
  tripId: "trip-1",
  places: [place],
  onPlaceSelect: vi.fn(),
  onRouteChange: vi.fn(),
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("realtime plan status in Vietnamese (plan 39 §4.4)", () => {
  it("translates the connecting status and the saved-plan preview", () => {
    // The authorization request never answers: the plan stays in "connecting".
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    const { container } = render(
      <LocaleProvider locale="vi">
        <RealtimePlanBoundary {...props} initialItinerary={itinerary} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Đang kết nối…");
    expect(
      screen.getByText("Đang hiện lịch trình đã lưu. Bạn có thể sửa khi đã kết nối."),
    ).toBeVisible();
    expect(screen.getByText("Chỉ xem")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ngày 1" })).toBeVisible();
    expect(container.textContent).not.toMatch(/Connecting|Showing|View only|Day 1/);
  });

  it("translates the offline status and the Reconnect button", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    render(
      <LocaleProvider locale="vi">
        <RealtimePlanBoundary {...props} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Bạn đang ngoại tuyến");
    expect(screen.getByRole("button", { name: "Kết nối lại" })).toBeVisible();
  });
});

describe("map loader in Vietnamese", () => {
  it("translates the loading text shown before the map code arrives", () => {
    render(
      <LocaleProvider locale="vi">
        <PlaceMapLoader places={[place]} onSelect={vi.fn()} />
      </LocaleProvider>,
    );
    expect(screen.getByText("Đang tải bản đồ…")).toBeInTheDocument();
  });
});
