import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  deleteOfflineRecord: vi.fn(),
  getOfflineRecord: vi.fn(),
  offlineStoreSupported: vi.fn(),
  putOfflineRecord: vi.fn(),
}));
const worker = vi.hoisted(() => ({ prepareOfflineShell: vi.fn() }));
vi.mock("@/shared/offline/offline-store", () => store);
vi.mock("@/shared/offline/offline-worker", () => worker);

import {
  OFFLINE_REFRESH_AFTER_MS,
  OFFLINE_UPDATED_EVENT,
  refreshOfflineCopy,
} from "@/modules/planning/ui/offline-sync";

const itinerary = {
  tripId: "t1",
  name: "Hà Giang",
  destination: "Hà Giang",
  days: [{ dayIndex: 1, date: "2026-12-20", notes: null, stops: [] }],
};
const SAVED = "2026-12-24T08:00:00.000Z";
const later = () => Date.parse(SAVED) + OFFLINE_REFRESH_AFTER_MS + 1;

/** Phản hồi giả của fetch. */
function apiResponse(status: number, body: unknown = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

let events: Array<{ tripId: string; savedAt: string | null }>;
/** Ghi lại các sự kiện "bản offline đã đổi". */
const listener = (event: Event) =>
  events.push((event as CustomEvent<{ tripId: string; savedAt: string | null }>).detail);

beforeEach(() => {
  events = [];
  window.addEventListener(OFFLINE_UPDATED_EVENT, listener);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  store.offlineStoreSupported.mockReturnValue(true);
  store.getOfflineRecord.mockResolvedValue({ key: "itinerary:t1", savedAt: SAVED, value: {} });
  store.putOfflineRecord.mockImplementation(async (key: string, value: unknown) => ({
    key,
    value,
    savedAt: "2026-12-24T09:00:00.000Z",
  }));
  store.deleteOfflineRecord.mockResolvedValue(undefined);
  worker.prepareOfflineShell.mockResolvedValue(undefined);
});
afterEach(() => {
  window.removeEventListener(OFFLINE_UPDATED_EVENT, listener);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("refreshOfflineCopy", () => {
  it("refreshes a saved copy, tells the page and keeps the offline page current", async () => {
    const fetchMock = vi.fn().mockResolvedValue(apiResponse(200, itinerary));
    vi.stubGlobal("fetch", fetchMock);

    expect(await refreshOfflineCopy("t1", later)).toBe("refreshed");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/t1/offline", { cache: "no-store" });
    expect(store.putOfflineRecord).toHaveBeenCalledWith("itinerary:t1", itinerary);
    expect(worker.prepareOfflineShell).toHaveBeenCalled();
    expect(events).toEqual([{ tripId: "t1", savedAt: "2026-12-24T09:00:00.000Z" }]);
  });

  it("does nothing for a trip that was never saved, a fresh copy, or without a network", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    store.getOfflineRecord.mockResolvedValueOnce(null);
    expect(await refreshOfflineCopy("t1", later)).toBe("skipped");
    expect(await refreshOfflineCopy("t1", () => Date.parse(SAVED) + 1000)).toBe("skipped");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(await refreshOfflineCopy("t1", later)).toBe("skipped");
    store.offlineStoreSupported.mockReturnValue(false);
    expect(await refreshOfflineCopy("t1", later)).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes the copy of a trip the person can no longer open", async () => {
    for (const status of [403, 404]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(apiResponse(status)));
      expect(await refreshOfflineCopy("t1", later)).toBe("removed");
    }
    expect(store.deleteOfflineRecord).toHaveBeenCalledWith("itinerary:t1");
    expect(events).toEqual([
      { tripId: "t1", savedAt: null },
      { tripId: "t1", savedAt: null },
    ]);
  });

  it("keeps the copy when the request fails or the session ended", async () => {
    for (const response of [apiResponse(401), apiResponse(500), apiResponse(200, { bad: 1 })]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      expect(await refreshOfflineCopy("t1", later)).toBe("failed");
    }
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    expect(await refreshOfflineCopy("t1", later)).toBe("failed");
    expect(store.deleteOfflineRecord).not.toHaveBeenCalled();
    expect(store.putOfflineRecord).not.toHaveBeenCalled();
  });

  it("still counts as refreshed when the offline page cannot be cached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(apiResponse(200, itinerary)));
    worker.prepareOfflineShell.mockRejectedValue(new Error("timeout"));
    expect(await refreshOfflineCopy("t1", later)).toBe("refreshed");
  });
});
