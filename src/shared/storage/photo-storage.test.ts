import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn(), list: vi.fn() }));
vi.mock("@vercel/blob", () => blob);

const { logUnexpectedError } = vi.hoisted(() => ({ logUnexpectedError: vi.fn() }));
vi.mock("@/shared/http/log", () => ({ logUnexpectedError }));

import {
  PhotoStorageError,
  getPhotoStorage,
  readLocalPhoto,
  createMemoryPhotoStorage,
  isPhotoStorageEnabled,
  resolvePhotoStorageDriver,
} from "@/shared/storage/photo-storage";

afterEach(() => {
  vi.restoreAllMocks();
  blob.put.mockReset();
  blob.del.mockReset();
  blob.list.mockReset();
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

describe("blob driver", () => {
  function blobStorage() {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "token");
    vi.stubEnv("PHOTO_STORAGE_DRIVER", "");
    const storage = getPhotoStorage();
    if (!storage) throw new Error("expected a storage");
    return storage;
  }

  it("puts a public blob with a random suffix, the content type and a long cache", async () => {
    blob.put.mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/trips/t/p-abc.webp",
      pathname: "trips/t/p-abc.webp",
    });

    const stored = await blobStorage().put(
      "trips/t/p.webp",
      Uint8Array.from([1, 2, 3]),
      "image/webp",
    );

    expect(stored).toEqual({
      url: "https://store.public.blob.vercel-storage.com/trips/t/p-abc.webp",
      storageKey: "trips/t/p-abc.webp",
    });
    expect(blob.put).toHaveBeenCalledTimes(1);
    const [pathname, body, options] = blob.put.mock.calls[0] ?? [];
    expect(pathname).toBe("trips/t/p.webp");
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(options).toEqual({
      access: "public",
      addRandomSuffix: true,
      contentType: "image/webp",
      cacheControlMaxAge: 31_536_000,
    });
  });

  it("wraps SDK failures in PhotoStorageError without leaking the cause message", async () => {
    blob.put.mockRejectedValue(new Error("token abc is invalid"));
    blob.del.mockRejectedValue(new Error("boom"));

    const storage = blobStorage();
    await expect(storage.put("a.webp", new Uint8Array([1]), "image/webp")).rejects.toBeInstanceOf(
      PhotoStorageError,
    );
    await expect(storage.delete(["a"])).rejects.toBeInstanceOf(PhotoStorageError);
    const error = await storage.put("a.webp", new Uint8Array([1]), "image/webp").catch((e) => e);
    expect(error.message).toBe("photo storage put failed");
  });

  it("does not call the SDK to delete nothing, and deletes keys in one call", async () => {
    const storage = blobStorage();
    await storage.delete([]);
    expect(blob.del).not.toHaveBeenCalled();
    await storage.delete(["a", "b"]);
    expect(blob.del).toHaveBeenCalledWith(["a", "b"]);
  });

  it("lists by prefix and hands back the cursor only when there is more", async () => {
    blob.list.mockResolvedValueOnce({
      blobs: [{ pathname: "trips/a" }, { pathname: "trips/b" }],
      hasMore: true,
      cursor: "next",
    });
    blob.list.mockResolvedValueOnce({ blobs: [{ pathname: "trips/c" }], hasMore: false });

    const storage = blobStorage();
    expect(await storage.list("trips/")).toEqual({
      storageKeys: ["trips/a", "trips/b"],
      cursor: "next",
    });
    expect(await storage.list("trips/", "next")).toEqual({
      storageKeys: ["trips/c"],
      cursor: undefined,
    });
    expect(blob.list).toHaveBeenLastCalledWith({ prefix: "trips/", cursor: "next", limit: 1000 });
  });
});

describe("local driver", () => {
  async function withTempCwd(
    run: (storage: NonNullable<ReturnType<typeof getPhotoStorage>>) => Promise<void>,
  ) {
    const directory = await mkdtemp(path.join(tmpdir(), "tripshare-photos-"));
    vi.spyOn(process, "cwd").mockReturnValue(directory);
    vi.stubEnv("PHOTO_STORAGE_DRIVER", "local");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    try {
      const storage = getPhotoStorage();
      if (!storage) throw new Error("expected a storage");
      await run(storage);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  it("writes a file, serves it back by key and removes it", async () => {
    await withTempCwd(async (storage) => {
      const stored = await storage.put(
        "trips/t1/p1.webp",
        Uint8Array.from([9, 8, 7]),
        "image/webp",
      );

      expect(stored.storageKey).toMatch(/^trips\/t1\/p1-[0-9a-f]{8}\.webp$/);
      expect(stored.url).toBe(`/api/v1/dev-photos/${stored.storageKey}`);
      const onDisk = await readFile(
        path.join(process.cwd(), ".tripshare", "photos", ...stored.storageKey.split("/")),
      );
      expect([...onDisk]).toEqual([9, 8, 7]);
      expect(await readLocalPhoto(stored.storageKey)).toEqual({
        bytes: Uint8Array.from([9, 8, 7]),
        contentType: "image/webp",
      });
      expect((await storage.list("trips/t1/")).storageKeys).toEqual([stored.storageKey]);

      await storage.delete([stored.storageKey, "trips/none.webp"]);
      expect(await readLocalPhoto(stored.storageKey)).toBeNull();
      expect((await storage.list("trips/")).storageKeys).toEqual([]);
    });
  });

  it("refuses keys that could leave the photo folder", async () => {
    await withTempCwd(async (storage) => {
      for (const key of [
        "../secret.webp",
        "trips/../../x.webp",
        "/etc/passwd.webp",
        "a b.webp",
        "",
      ]) {
        expect(await readLocalPhoto(key)).toBeNull();
      }
      await expect(
        storage.put("../x.webp", new Uint8Array([1]), "image/webp"),
      ).rejects.toBeInstanceOf(PhotoStorageError);
      expect(await readLocalPhoto("trips/t/unknown.png")).toBeNull();
    });
  });
});
