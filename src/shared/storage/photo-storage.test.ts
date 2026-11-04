import { afterEach, describe, expect, it, vi } from "vitest";

const { logUnexpectedError } = vi.hoisted(() => ({ logUnexpectedError: vi.fn() }));
vi.mock("@/shared/http/log", () => ({ logUnexpectedError }));

import {
  createMemoryPhotoStorage,
  isPhotoStorageEnabled,
  resolvePhotoStorageDriver,
} from "@/shared/storage/photo-storage";

afterEach(() => {
  vi.unstubAllEnvs();
  logUnexpectedError.mockReset();
});

describe("resolvePhotoStorageDriver", () => {
  it("is off without a token and without the local driver", () => {
    expect(resolvePhotoStorageDriver({}, "production")).toEqual({
      driver: null,
      ignoredLocal: false,
    });
    expect(resolvePhotoStorageDriver({}, "development").driver).toBeNull();
  });

  it("uses Blob when the token is set", () => {
    expect(resolvePhotoStorageDriver({ BLOB_READ_WRITE_TOKEN: "t" }, "production").driver).toBe(
      "blob",
    );
    expect(resolvePhotoStorageDriver({ BLOB_READ_WRITE_TOKEN: "t" }, "development").driver).toBe(
      "blob",
    );
  });

  it("uses the local driver only outside production", () => {
    expect(resolvePhotoStorageDriver({ PHOTO_STORAGE_DRIVER: "local" }, "test").driver).toBe(
      "local",
    );
    // Even with a token present, an explicit local choice wins in dev and E2E.
    expect(
      resolvePhotoStorageDriver(
        { PHOTO_STORAGE_DRIVER: "local", BLOB_READ_WRITE_TOKEN: "t" },
        "development",
      ).driver,
    ).toBe("local");
  });

  it("ignores the local driver in production and says so", () => {
    expect(resolvePhotoStorageDriver({ PHOTO_STORAGE_DRIVER: "local" }, "production")).toEqual({
      driver: null,
      ignoredLocal: true,
    });
    expect(
      resolvePhotoStorageDriver(
        { PHOTO_STORAGE_DRIVER: "local", BLOB_READ_WRITE_TOKEN: "t" },
        "production",
      ),
    ).toEqual({ driver: "blob", ignoredLocal: true });
  });
});

describe("isPhotoStorageEnabled", () => {
  it("follows the environment and treats a broken value as off, with a log", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("PHOTO_STORAGE_DRIVER", "");
    expect(isPhotoStorageEnabled()).toBe(false);
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "token");
    expect(isPhotoStorageEnabled()).toBe(true);
    vi.stubEnv("PHOTO_STORAGE_DRIVER", "s3");
    expect(isPhotoStorageEnabled()).toBe(false);
    expect(logUnexpectedError.mock.calls[0]?.[1]).toEqual({ route: "env:photo" });
  });
});

describe("createMemoryPhotoStorage", () => {
  it("stores, lists by prefix and deletes, adding a unique part to each key", async () => {
    const storage = createMemoryPhotoStorage();
    const bytes = Uint8Array.from([1, 2, 3]);

    const first = await storage.put("trips/t1/p1.webp", bytes, "image/webp");
    const second = await storage.put("trips/t1/p1.webp", bytes, "image/webp");
    await storage.put("trips/t2/p9.jpg", bytes, "image/jpeg");

    expect(first.storageKey).not.toBe(second.storageKey);
    expect(first.storageKey).toMatch(/^trips\/t1\/p1-m\d+\.webp$/);
    expect(first.url).toContain(first.storageKey);
    expect((await storage.list("trips/t1/")).storageKeys).toHaveLength(2);

    await storage.delete([first.storageKey, "missing"]);
    await storage.delete([]);
    expect((await storage.list("trips/t1/")).storageKeys).toEqual([second.storageKey]);
  });
});
