import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  deleteOfflineRecord: vi.fn(),
  listOfflineRecords: vi.fn(),
  offlineStoreSupported: vi.fn(),
}));
vi.mock("@/shared/offline/offline-store", () => store);

import { OfflineTrips } from "@/modules/planning/ui/offline-trips";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const trip = (id: string, name: string, savedAt: string) => ({
  key: `itinerary:${id}`,
  savedAt,
  value: {
    tripId: id,
    name,
    destination: "Việt Nam",
    days: [
      {
        dayIndex: 1,
        date: "2026-12-20",
        notes: "Dậy sớm",
        stops: [
          {
            name: "Cột cờ Lũng Cú",
            address: "Đồng Văn",
            latitude: 23.36,
            longitude: 105.31,
            startTime: "08:30",
            notes: null,
          },
          {
            name: "Phố cổ Đồng Văn",
            address: null,
            latitude: 23.27,
            longitude: 105.36,
            startTime: null,
            notes: "Ăn trưa",
          },
        ],
      },
      {
        dayIndex: 2,
        date: "2026-12-21",
        notes: null,
        stops: [
          {
            name: "Homestay Mèo Vạc",
            address: null,
            latitude: 23.15,
            longitude: 105.41,
            startTime: "18:00",
            notes: null,
          },
        ],
      },
    ],
  },
});

/** Đặt trạng thái mạng của trình duyệt. */
function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value: online });
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
}

beforeEach(() => {
  store.offlineStoreSupported.mockReturnValue(true);
  store.deleteOfflineRecord.mockResolvedValue(undefined);
  store.listOfflineRecords.mockResolvedValue([
    trip("a", "Hà Giang", "2026-12-14T08:00:00.000Z"),
    trip("b", "Đà Lạt", "2026-12-10T08:00:00.000Z"),
    { key: "itinerary:c", savedAt: "2026-12-01T00:00:00.000Z", value: { broken: true } },
  ]);
  window.location.hash = "";
  document.cookie = "tripshare-locale=; Max-Age=0; Path=/";
});
afterEach(() => {
  vi.clearAllMocks();
  setOnline(true);
});

describe("OfflineTrips", () => {
  it("lists the saved trips and skips a record that is damaged", async () => {
    render(<OfflineTrips />);
    const list = await screen.findByRole("list", { name: "Saved trips" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Hà Giang")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: "Open Đà Lạt" })).toHaveAttribute("href", "#b");
  });

  it("opens one trip from the address hash and shows days, times and when it was saved", async () => {
    window.location.hash = "#a";
    render(<OfflineTrips />);
    expect(await screen.findByRole("heading", { level: 2, name: "Hà Giang" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /^Day 1 · / })).toBeInTheDocument();
    expect(screen.getByText(/Cột cờ Lũng Cú/)).toBeInTheDocument();
    expect(screen.getByText(/08:30/)).toBeInTheDocument();
    expect(screen.getByText(/Any time/)).toBeInTheDocument();
    expect(screen.getByText("Đồng Văn")).toBeInTheDocument();
    expect(screen.getByText(/as it was when you saved it/)).toHaveTextContent(/^Saved .*\d/);
    expect(screen.getByRole("link", { name: "All saved trips" })).toHaveAttribute("href", "#");
  });

  it("draws a sketch of the day and links each stop to a maps app", async () => {
    window.location.hash = "#a";
    render(<OfflineTrips />);
    const sketch = await screen.findByRole("img", {
      name: "Sketch of day 1: 2 stops in order, north at the top.",
    });
    expect(sketch.querySelectorAll("circle")).toHaveLength(2);
    expect(sketch.querySelector("polyline")).not.toBeNull();
    expect(screen.getByText(/Not a map: roads are not shown/)).toBeInTheDocument();
    // One sketch only: a day needs two stops for the drawing to say anything.
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Open Cột cờ Lũng Cú in a maps app" })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=23.360000%2C105.310000",
    );
  });

  it("removes a trip from the device and from the list", async () => {
    const user = userEvent.setup();
    render(<OfflineTrips />);
    await user.click(
      await screen.findByRole("button", { name: "Remove Hà Giang from this device" }),
    );
    expect(store.deleteOfflineRecord).toHaveBeenCalledWith("itinerary:a");
    expect(screen.queryByText("Hà Giang")).not.toBeInTheDocument();
    expect(screen.getByText("Đà Lạt")).toBeInTheDocument();
  });

  it("says when nothing is saved", async () => {
    store.listOfflineRecords.mockResolvedValue([]);
    render(<OfflineTrips />);
    expect(await screen.findByText(/No trips saved yet/)).toBeInTheDocument();
  });

  it("tells the person whether they are offline, and only links to My trips online", async () => {
    render(<OfflineTrips />);
    await screen.findByRole("list", { name: "Saved trips" });
    expect(screen.getByText(/You are online/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to my trips" })).toHaveAttribute("href", "/trips");
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Go to my trips" })).not.toBeInTheDocument();
  });

  it("reports a store that cannot be read", async () => {
    store.listOfflineRecords.mockRejectedValue(new Error("blocked"));
    render(<OfflineTrips />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be read");
  });

  it("uses the language in the cookie, not the one the page was built in", async () => {
    document.cookie = "tripshare-locale=vi; Path=/";
    render(
      <LocaleProvider locale="en">
        <OfflineTrips />
      </LocaleProvider>,
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Chuyến đi đã lưu" }),
    ).toBeInTheDocument();
  });
});
