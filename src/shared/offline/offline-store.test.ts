import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteOfflineDatabase,
  deleteOfflineRecord,
  getOfflineRecord,
  listOfflineRecords,
  OFFLINE_DB_NAME,
  offlineStoreSupported,
  putOfflineRecord,
} from "@/shared/offline/offline-store";
import { createFakeIndexedDb, type FakeIndexedDb } from "@/shared/offline/testing/fake-indexeddb";

let fake: FakeIndexedDb;

beforeEach(() => {
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", fake);
});
afterEach(() => vi.unstubAllGlobals());

describe("offline store", () => {
  it("saves, reads and overwrites a record by key", async () => {
    await putOfflineRecord("itinerary:a", { name: "Hà Giang" }, "2026-12-14T08:00:00.000Z");
    expect(await getOfflineRecord("itinerary:a")).toEqual({
      key: "itinerary:a",
      savedAt: "2026-12-14T08:00:00.000Z",
      value: { name: "Hà Giang" },
    });
    await putOfflineRecord("itinerary:a", { name: "Hà Giang 2" }, "2026-12-15T08:00:00.000Z");
    expect((await getOfflineRecord<{ name: string }>("itinerary:a"))?.value.name).toBe(
      "Hà Giang 2",
    );
    expect(await getOfflineRecord("missing")).toBeNull();
  });

  it("lists the most recently saved first and deletes one record", async () => {
    await putOfflineRecord("a", 1, "2026-12-01T00:00:00.000Z");
    await putOfflineRecord("b", 2, "2026-12-03T00:00:00.000Z");
    await putOfflineRecord("c", 3, "2026-12-02T00:00:00.000Z");
    expect((await listOfflineRecords()).map((record) => record.key)).toEqual(["b", "c", "a"]);
    await deleteOfflineRecord("b");
    expect((await listOfflineRecords()).map((record) => record.key)).toEqual(["c", "a"]);
  });

  it("closes every connection it opens", async () => {
    await putOfflineRecord("a", 1);
    await getOfflineRecord("a");
    await listOfflineRecords();
    await deleteOfflineRecord("a");
    expect(fake.openConnections()).toBe(0);
  });

  it("deletes the whole database", async () => {
    await putOfflineRecord("a", 1);
    expect(fake.names()).toEqual([OFFLINE_DB_NAME]);
    await deleteOfflineDatabase();
    expect(fake.names()).toEqual([]);
    expect(await listOfflineRecords()).toEqual([]);
  });

  it("reports whether IndexedDB exists", () => {
    expect(offlineStoreSupported()).toBe(true);
    vi.stubGlobal("indexedDB", undefined);
    expect(offlineStoreSupported()).toBe(false);
  });
});
