import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  deleteOfflineRecord: vi.fn(),
  getOfflineRecord: vi.fn(),
  offlineStoreSupported: vi.fn(),
  putOfflineRecord: vi.fn(),
}));
const worker = vi.hoisted(() => ({
  prepareOfflineShell: vi.fn(),
  serviceWorkerSupported: vi.fn(),
}));
vi.mock("@/shared/offline/offline-store", () => store);
vi.mock("@/shared/offline/offline-worker", () => worker);

import { SaveOfflineButton } from "@/modules/planning/ui/save-offline-button";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const itinerary = {
  tripId: "t1",
  name: "Hà Giang",
  destination: "Hà Giang",
  days: [{ dayIndex: 1, date: "2026-12-20", notes: null, stops: [] }],
};

/** Phản hồi giả của fetch. */
function apiResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  store.offlineStoreSupported.mockReturnValue(true);
  store.getOfflineRecord.mockResolvedValue(null);
  store.putOfflineRecord.mockImplementation(async (key: string, value: unknown) => ({
    key,
    value,
    savedAt: "2026-12-14T08:00:00.000Z",
  }));
  store.deleteOfflineRecord.mockResolvedValue(undefined);
  worker.serviceWorkerSupported.mockReturnValue(true);
  worker.prepareOfflineShell.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SaveOfflineButton", () => {
  it("fetches the itinerary, prepares the offline page and stores the copy", async () => {
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, itinerary));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<SaveOfflineButton tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "Save for offline" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/offline",
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(await screen.findByRole("button", { name: "Update offline copy" })).toBeInTheDocument();
    expect(worker.prepareOfflineShell).toHaveBeenCalledTimes(1);
    expect(store.putOfflineRecord).toHaveBeenCalledWith("itinerary:t1", itinerary);
    expect(screen.getByRole("status")).toHaveTextContent(/^Saved on this device · /);
  });

  it("shows when a copy already exists and removes it on request", async () => {
    store.getOfflineRecord.mockResolvedValue({
      key: "itinerary:t1",
      value: itinerary,
      savedAt: "2026-12-14T08:00:00.000Z",
    });
    const user = userEvent.setup();
    render(<SaveOfflineButton tripId="t1" />);
    await user.click(await screen.findByRole("button", { name: "Remove offline copy" }));
    expect(store.deleteOfflineRecord).toHaveBeenCalledWith("itinerary:t1");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Offline copy removed."),
    );
    expect(screen.getByRole("button", { name: "Save for offline" })).toBeInTheDocument();
  });

  it("stores nothing when the page cannot be prepared", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(apiResponse(200, itinerary)));
    worker.prepareOfflineShell.mockRejectedValue(new Error("no worker"));
    const user = userEvent.setup();
    render(<SaveOfflineButton tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "Save for offline" }));
    expect(await screen.findByText(/Could not save for offline/)).toBeInTheDocument();
    expect(store.putOfflineRecord).not.toHaveBeenCalled();
  });

  it("reports a failed request and a reply that is not an itinerary", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(apiResponse(403, {}))
      .mockResolvedValueOnce(apiResponse(200, { nonsense: true }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<SaveOfflineButton tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "Save for offline" }));
    expect(await screen.findByText(/Could not save for offline/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save for offline" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Could not save for offline/)).toBeInTheDocument();
    expect(store.putOfflineRecord).not.toHaveBeenCalled();
  });

  it("says so when the browser cannot keep pages offline", async () => {
    worker.serviceWorkerSupported.mockReturnValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<SaveOfflineButton tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "Save for offline" }));
    expect(screen.getByRole("status")).toHaveTextContent("This browser cannot keep trips");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is written in Vietnamese for a Vietnamese page", async () => {
    render(
      <LocaleProvider locale="vi">
        <SaveOfflineButton tripId="t1" />
      </LocaleProvider>,
    );
    expect(screen.getByRole("button", { name: "Lưu để xem offline" })).toBeInTheDocument();
  });
});
