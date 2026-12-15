import { afterEach, describe, expect, it, vi } from "vitest";

const { deleteOfflineDatabase, offlineStoreSupported, removeOfflineShell } = vi.hoisted(() => ({
  deleteOfflineDatabase: vi.fn(),
  offlineStoreSupported: vi.fn(),
  removeOfflineShell: vi.fn(),
}));
vi.mock("@/shared/offline/offline-store", () => ({ deleteOfflineDatabase, offlineStoreSupported }));
vi.mock("@/shared/offline/offline-worker", () => ({ removeOfflineShell }));

import { clearOfflineData } from "@/shared/offline/clear-offline-data";

afterEach(() => vi.clearAllMocks());

describe("clearOfflineData", () => {
  it("drops the saved trips and the cached page", async () => {
    offlineStoreSupported.mockReturnValue(true);
    deleteOfflineDatabase.mockResolvedValue(undefined);
    removeOfflineShell.mockResolvedValue(undefined);
    await clearOfflineData();
    expect(deleteOfflineDatabase).toHaveBeenCalledTimes(1);
    expect(removeOfflineShell).toHaveBeenCalledTimes(1);
  });

  it("never throws, even when the browser refuses both steps", async () => {
    offlineStoreSupported.mockReturnValue(true);
    deleteOfflineDatabase.mockRejectedValue(new Error("blocked"));
    removeOfflineShell.mockRejectedValue(new Error("no caches"));
    await expect(clearOfflineData()).resolves.toBeUndefined();
  });

  it("skips IndexedDB where it does not exist", async () => {
    offlineStoreSupported.mockReturnValue(false);
    removeOfflineShell.mockResolvedValue(undefined);
    await clearOfflineData();
    expect(deleteOfflineDatabase).not.toHaveBeenCalled();
  });
});
