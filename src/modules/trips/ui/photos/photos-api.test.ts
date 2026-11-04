import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PhotosApiError,
  deletePhoto,
  describePhotoError,
  fetchPhotos,
  reorderPhotos,
  updatePhotoCaption,
  uploadPhoto,
} from "@/modules/trips/ui/photos/photos-api";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fail = (status: number, code: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code, message: "server words" } }), { status, headers });

describe("photo requests", () => {
  it("uploads the encoded bytes with their type and measured size", async () => {
    const photo = {
      id: "p1",
      url: "u",
      width: 800,
      height: 600,
      caption: null,
      position: 0,
      createdAt: "",
    };
    fetchMock.mockResolvedValue(ok(photo, 201));
    const blob = new Blob([new Uint8Array(4)], { type: "image/webp" });

    const created = await uploadPhoto("trip/1", {
      blob,
      width: 800,
      height: 600,
      contentType: "image/webp",
    });

    expect(created).toEqual(photo);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/trips/trip%2F1/photos?width=800&height=600");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "content-type": "image/webp" },
      body: blob,
    });
  });

  it("sends the order, a caption change and a delete to their routes", async () => {
    fetchMock
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok({ id: "p1" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(ok([]));

    await reorderPhotos("t1", ["b", "a"]);
    await updatePhotoCaption("t1", "p 1", "Lanterns");
    await deletePhoto("t1", "p 1");
    await fetchPhotos("t1");

    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method ?? "GET"])).toEqual([
      ["/api/v1/trips/t1/photos/order", "PUT"],
      ["/api/v1/trips/t1/photos/p%201", "PATCH"],
      ["/api/v1/trips/t1/photos/p%201", "DELETE"],
      ["/api/v1/trips/t1/photos", "GET"],
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      photoIds: ["b", "a"],
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ caption: "Lanterns" });
  });

  it("turns an error response into a PhotosApiError with its code and Retry-After", async () => {
    fetchMock.mockResolvedValue(fail(429, "RATE_LIMITED", { "retry-after": "125" }));

    const error = await fetchPhotos("t1").catch((cause) => cause);

    expect(error).toBeInstanceOf(PhotosApiError);
    expect(error).toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfterSeconds: 125 });
  });

  it("reports a network failure as status 0", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));

    await expect(fetchPhotos("t1")).rejects.toMatchObject({ status: 0 });
  });
});

describe("describePhotoError", () => {
  const error = (status: number, code?: string, retry?: number) =>
    new PhotosApiError("raw server text", status, code, retry);

  it.each([
    [error(429, "RATE_LIMITED", 120), "You've added a lot of photos. Try again in 2 minutes."],
    [error(429, "RATE_LIMITED", 30), "You've added a lot of photos. Try again in 1 minute."],
    [error(429), "You've added a lot of photos. Try again later."],
    [error(413), "This photo is too large. Try a smaller one."],
    [error(401), "Sign in again to add photos."],
    [error(403, "FORBIDDEN"), "Only the trip owner can change photos."],
    [error(404, "TRIP_NOT_FOUND"), "This trip no longer exists."],
    [error(409, "PHOTO_LIMIT_REACHED"), "This trip already has 10 photos."],
    [error(415, "PHOTO_UNSUPPORTED_TYPE"), "Use a JPEG, PNG, WebP or HEIC photo."],
    [error(400, "PHOTO_INVALID"), "This photo could not be read. Try another one."],
    [error(503, "PHOTO_STORAGE_FULL"), "Photo storage is full for now. Try again later."],
    [
      error(503, "PHOTO_STORAGE_UNAVAILABLE"),
      "Photos are not available right now. Try again later.",
    ],
    [error(500, "SOMETHING_ELSE"), "Could not add this photo. Try again."],
    [new Error("boom"), "Could not add this photo. Try again."],
  ])("describes %#", (value, text) => {
    expect(describePhotoError(value)).toBe(text);
  });

  it("never shows the raw server text and takes a custom fallback", () => {
    expect(describePhotoError(error(500), "Could not delete.")).toBe("Could not delete.");
    expect(describePhotoError(error(500))).not.toContain("raw server text");
  });
});
