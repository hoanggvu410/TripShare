import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

// The store is a memory fake; `enabled` models a deployment without a Blob token.
const photoStore = vi.hoisted(() => ({ storage: null as unknown, enabled: true }));
vi.mock("@/shared/storage/photo-storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/storage/photo-storage")>();
  return {
    ...actual,
    getPhotoStorage: () => (photoStore.enabled ? photoStore.storage : null),
    isPhotoStorageEnabled: () => photoStore.enabled,
  };
});

import {
  DELETE as deletePhotoRoute,
  PATCH as patchPhotoRoute,
} from "@/app/api/v1/trips/[tripId]/photos/[photoId]/route";
import { PUT as orderRoute } from "@/app/api/v1/trips/[tripId]/photos/order/route";
import { GET as listRoute, POST as uploadRoute } from "@/app/api/v1/trips/[tripId]/photos/route";
import { TripRole } from "@/generated/prisma/client";
import { TRIP_PHOTO_MAX_BYTES } from "@/modules/trips/domain/photos";
import { deleteTrip } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { RATE_LIMITS } from "@/shared/http/rate-limit";
import {
  PhotoStorageError,
  createMemoryPhotoStorage,
  type MemoryPhotoStorage,
} from "@/shared/storage/photo-storage";

const origin = new URL(getAuthEnvironment().APP_URL).origin;
let memory: MemoryPhotoStorage;

const text = (value: string) => Array.from(value, (char) => char.charCodeAt(0));
const u32le = (value: number) => [
  value & 255,
  (value >> 8) & 255,
  (value >> 16) & 255,
  value >> 24,
];

function webp(extraBytes = 0): Uint8Array {
  const payload = Array.from({ length: 6 + extraBytes }, (_, index) => index % 250);
  const padding = payload.length % 2 === 1 ? [0] : []; // RIFF chunks are padded to even length
  const body = [...text("WEBP"), ...text("VP8 "), ...u32le(payload.length), ...payload, ...padding];
  return Uint8Array.from([...text("RIFF"), ...u32le(body.length), ...body]);
}

function jpeg(withExif: boolean): Uint8Array {
  const jfif = [0xff, 0xe0, 0, 16, ...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const exif = withExif ? [0xff, 0xe1, 0, 12, ...text("Exif\0\0"), 0x49, 0x49, 0x2a, 0] : [];
  return Uint8Array.from([0xff, 0xd8, ...jfif, ...exif, 0xff, 0xda, 0, 2, 0x11, 0x22, 0xff, 0xd9]);
}

async function user(name: string) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

async function trip(ownerId: string, memberIds: string[] = []) {
  return prisma.trip.create({
    data: {
      name: "Photo trip",
      destination: "Hoi An",
      startDate: new Date("2026-12-12T00:00:00.000Z"),
      endDate: new Date("2026-12-14T00:00:00.000Z"),
      createdBy: ownerId,
      members: {
        create: [
          { userId: ownerId, role: TripRole.OWNER },
          ...memberIds.map((userId) => ({ userId, role: TripRole.MEMBER })),
        ],
      },
    },
  });
}

async function seedPhotos(tripId: string, uploadedBy: string, count: number, sizeBytes = 1000) {
  const rows = [];
  for (let position = 0; position < count; position += 1) {
    rows.push(
      await prisma.tripPhoto.create({
        data: {
          tripId,
          uploadedBy,
          storageKey: `trips/${tripId}/seed-${position}.webp`,
          url: `https://photos.test/seed-${position}.webp`,
          contentType: "image/webp",
          sizeBytes,
          width: 1600,
          height: 1200,
          position,
        },
      }),
    );
  }
  return rows;
}

function signedInAs(userId: string | null) {
  authMock.mockResolvedValue(userId ? { user: { id: userId } } : null);
}

const tripContext = (tripId: string) => ({ params: Promise.resolve({ tripId }) });
const photoContext = (tripId: string, photoId: string) => ({
  params: Promise.resolve({ tripId, photoId }),
});

function upload(
  tripId: string,
  body: Uint8Array | null,
  options: {
    contentType?: string;
    query?: string;
    withOrigin?: boolean;
  } = {},
) {
  const {
    contentType = "image/webp",
    query = "?width=1600&height=1200",
    withOrigin = true,
  } = options;
  return uploadRoute(
    new Request(`http://localhost/api/v1/trips/${tripId}/photos${query}`, {
      method: "POST",
      headers: { ...(withOrigin ? { origin } : {}), "content-type": contentType },
      body: body === null ? null : Buffer.from(body),
    }),
    tripContext(tripId),
  );
}

function json(method: string, url: string, body: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

async function bucketCount(prefix: string) {
  const rows = await prisma.rateLimitBucket.findMany({ where: { key: { startsWith: prefix } } });
  return rows.reduce((total, row) => total + row.count, 0);
}

async function clearTables() {
  await prisma.rateLimitBucket.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

beforeEach(async () => {
  authMock.mockReset();
  memory = createMemoryPhotoStorage();
  photoStore.storage = memory;
  photoStore.enabled = true;
  await clearTables();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("POST /api/v1/trips/:tripId/photos", () => {
  it("lets the OWNER add photos in order and returns no storage details", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);

    const first = await upload(t.id, webp());
    const second = await upload(t.id, jpeg(false), {
      contentType: "image/jpeg",
      query: "?width=800&height=600",
    });

    expect(first.status).toBe(201);
    const body = (await first.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      [
        "addedBy",
        "blocked",
        "caption",
        "createdAt",
        "height",
        "id",
        "mine",
        "position",
        "shareable",
        "url",
        "width",
      ].sort(),
    );
    expect(body).toMatchObject({ position: 0, width: 1600, height: 1200, caption: null });
    expect(body).toMatchObject({ mine: true, addedBy: "Owner", shareable: true, blocked: false });
    expect(second.status).toBe(201);
    expect(await second.json()).toMatchObject({ position: 1, width: 800, height: 600 });

    const rows = await prisma.tripPhoto.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => [row.position, row.contentType, row.uploadedBy])).toEqual([
      [0, "image/webp", owner.id],
      [1, "image/jpeg", owner.id],
    ]);
    expect(rows[0]?.sizeBytes).toBe(webp().length);
    expect(rows[0]?.publishedPosition).toBeNull();
    expect(rows[0]?.storageKey).toMatch(/^trips\/[0-9a-f-]+-m\d+\.webp$/);
    expect(memory.files.size).toBe(2);
  });

  it("rejects guests, wrong origins and outsiders before storing anything", async () => {
    const owner = await user("Owner");
    const outsider = await user("Outsider");
    const t = await trip(owner.id);

    signedInAs(null);
    expect((await upload(t.id, webp())).status).toBe(401);

    signedInAs(owner.id);
    expect((await upload(t.id, webp(), { withOrigin: false })).status).toBe(403);

    // Not a member of an existing Trip: 403 (404 is only for a Trip that does not exist).
    signedInAs(outsider.id);
    const outsiderResponse = await upload(t.id, webp());
    expect(outsiderResponse.status).toBe(403);
    expect(await errorCode(outsiderResponse)).toBe("FORBIDDEN");
    const missingTrip = await upload("no-such-trip", webp());
    expect(missingTrip.status).toBe(404);
    expect(await errorCode(missingTrip)).toBe("TRIP_NOT_FOUND");

    expect(await prisma.tripPhoto.count()).toBe(0);
    expect(memory.files.size).toBe(0);
  });

  it.each([
    [
      "an unsupported content type",
      webp(),
      { contentType: "image/png" },
      415,
      "PHOTO_UNSUPPORTED_TYPE",
    ],
    [
      "bytes that are not the declared type",
      jpeg(false),
      { contentType: "image/webp" },
      400,
      "PHOTO_INVALID",
    ],
    ["a JPEG that still has EXIF", jpeg(true), { contentType: "image/jpeg" }, 400, "PHOTO_INVALID"],
    ["an empty body", new Uint8Array(), {}, 400, "PHOTO_INVALID"],
    ["a width of 0", webp(), { query: "?width=0&height=1200" }, 400, null],
    ["a height above 4096", webp(), { query: "?width=1600&height=5000" }, 400, null],
    ["missing dimensions", webp(), { query: "" }, 400, null],
  ])("rejects %s and keeps nothing", async (_name, body, options, status, code) => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);

    const response = await upload(t.id, body, options);

    expect(response.status).toBe(status);
    if (code) expect(await errorCode(response)).toBe(code);
    expect(await prisma.tripPhoto.count()).toBe(0);
    expect(memory.files.size).toBe(0);
  });

  it("answers 413 for a body over the limit", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);

    const response = await upload(t.id, webp(TRIP_PHOTO_MAX_BYTES));

    expect(response.status).toBe(413);
    expect(await errorCode(response)).toBe("REQUEST_TOO_LARGE");
    expect(memory.files.size).toBe(0);
  });

  it("refuses the 11th photo without uploading the file", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    await seedPhotos(t.id, owner.id, 10);
    signedInAs(owner.id);

    const response = await upload(t.id, webp());

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("PHOTO_LIMIT_REACHED");
    expect(memory.files.size).toBe(0);
  });

  it("refuses a photo that would pass the storage cap", async () => {
    const owner = await user("Owner");
    const other = await trip(owner.id);
    await seedPhotos(other.id, owner.id, 1, 899_999_990);
    const t = await trip(owner.id);
    signedInAs(owner.id);

    const response = await upload(t.id, webp());

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe("PHOTO_STORAGE_FULL");
    expect(memory.files.size).toBe(0);
  });

  it("answers 503 and counts nothing when no store is configured", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    photoStore.enabled = false;

    const response = await upload(t.id, webp());

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe("PHOTO_STORAGE_UNAVAILABLE");
    expect(await bucketCount("photo-upload-")).toBe(0);
  });

  it("answers 503 and stores no row when the store fails", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    photoStore.storage = {
      ...memory,
      put: async () => {
        throw new PhotoStorageError("put", new Error("down"));
      },
    };

    const response = await upload(t.id, webp());

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe("PHOTO_STORAGE_UNAVAILABLE");
    expect(await prisma.tripPhoto.count()).toBe(0);
  });

  it("deletes the file when the row cannot be written because the limit was reached meanwhile", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    photoStore.storage = {
      ...memory,
      // Another upload fills the Trip while this file is on its way to the store.
      put: async (...args: Parameters<typeof memory.put>) => {
        const stored = await memory.put(...args);
        await seedPhotos(t.id, owner.id, 10);
        return stored;
      },
    };

    const response = await upload(t.id, webp());

    expect(response.status).toBe(409);
    expect(memory.files.size).toBe(0);
    expect(await prisma.tripPhoto.count()).toBe(10);
  });

  it("limits uploads per user and counts the global limit only for requests that pass", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    const limit = RATE_LIMITS.photoUploadHour.limit;

    // Cheap requests that are rejected after being counted (415), so no file is stored.
    for (let attempt = 0; attempt < limit; attempt += 1) {
      expect((await upload(t.id, webp(), { contentType: "image/png" })).status).toBe(415);
    }
    const blocked = await upload(t.id, webp(), { contentType: "image/png" });

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await bucketCount("photo-upload-global-day:")).toBe(limit);
    expect(await bucketCount("photo-upload-user-hour:")).toBe(limit + 1);
  });
});

describe("GET /api/v1/trips/:tripId/photos", () => {
  it("lists the photos in order for any member and hides them from others", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const outsider = await user("Outsider");
    const t = await trip(owner.id, [member.id]);
    await seedPhotos(t.id, owner.id, 3);
    const get = () => listRoute(new Request("http://localhost/x"), tripContext(t.id));

    signedInAs(member.id);
    const response = await get();
    expect(response.status).toBe(200);
    const photos = (await response.json()) as Array<{ position: number; url: string }>;
    expect(photos.map((photo) => photo.position)).toEqual([0, 1, 2]);
    expect(photos[0]?.url).toBe("https://photos.test/seed-0.webp");

    signedInAs(outsider.id);
    expect((await get()).status).toBe(403);
    signedInAs(null);
    expect((await get()).status).toBe(401);
  });
});

describe("PATCH /api/v1/trips/:tripId/photos/:photoId", () => {
  it("lets the OWNER set, trim and clear a caption", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    const [photo] = await seedPhotos(t.id, owner.id, 1);
    signedInAs(owner.id);
    const patch = (body: unknown) =>
      patchPhotoRoute(
        json("PATCH", `/api/v1/trips/${t.id}/photos/${photo!.id}`, body),
        photoContext(t.id, photo!.id),
      );

    const set = await patch({ caption: "  Hội An lanterns " });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({ caption: "Hội An lanterns" });
    expect(
      ((await (await patch({ caption: "   " })).json()) as { caption: unknown }).caption,
    ).toBeNull();
    expect((await patch({ caption: "x".repeat(81) })).status).toBe(400);
    expect((await patch({ caption: "ok", extra: true })).status).toBe(400);
  });

  it("is OWNER-only and does not reach a photo of another Trip", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const t = await trip(owner.id, [member.id]);
    const other = await trip(owner.id);
    const [photo] = await seedPhotos(t.id, owner.id, 1);
    const [otherPhoto] = await seedPhotos(other.id, owner.id, 1);

    signedInAs(member.id);
    expect(
      (await patchPhotoRoute(json("PATCH", "/x", { caption: "no" }), photoContext(t.id, photo!.id)))
        .status,
    ).toBe(403);

    signedInAs(owner.id);
    const crossed = await patchPhotoRoute(
      json("PATCH", "/x", { caption: "no" }),
      photoContext(t.id, otherPhoto!.id),
    );
    expect(crossed.status).toBe(404);
    expect(await errorCode(crossed)).toBe("PHOTO_NOT_FOUND");
  });
});

describe("PUT /api/v1/trips/:tripId/photos/order", () => {
  it("reorders to exactly the order sent", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    const [a, b, c] = await seedPhotos(t.id, owner.id, 3);
    signedInAs(owner.id);

    const response = await orderRoute(
      json("PUT", `/api/v1/trips/${t.id}/photos/order`, { photoIds: [c!.id, a!.id, b!.id] }),
      tripContext(t.id),
    );

    expect(response.status).toBe(200);
    const photos = (await response.json()) as Array<{ id: string; position: number }>;
    expect(photos.map((photo) => [photo.id, photo.position])).toEqual([
      [c!.id, 0],
      [a!.id, 1],
      [b!.id, 2],
    ]);
  });

  it("answers 409 when the ids are not the Trip's current photos and 400 for duplicates", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    const [a, b] = await seedPhotos(t.id, owner.id, 2);
    signedInAs(owner.id);
    const put = (photoIds: string[]) =>
      orderRoute(json("PUT", "/x", { photoIds }), tripContext(t.id));

    const missing = await put([a!.id]);
    expect(missing.status).toBe(409);
    expect(await errorCode(missing)).toBe("PHOTO_ORDER_MISMATCH");
    expect((await put([a!.id, "unknown"])).status).toBe(409);
    expect((await put([a!.id, a!.id])).status).toBe(400);
    expect((await put([b!.id, a!.id])).status).toBe(200);
  });

  it("is OWNER-only", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const t = await trip(owner.id, [member.id]);
    const [a] = await seedPhotos(t.id, owner.id, 1);
    signedInAs(member.id);

    const response = await orderRoute(json("PUT", "/x", { photoIds: [a!.id] }), tripContext(t.id));

    expect(response.status).toBe(403);
  });
});

describe("DELETE /api/v1/trips/:tripId/photos/:photoId", () => {
  const remove = (tripId: string, photoId: string) =>
    deletePhotoRoute(
      new Request("http://localhost/x", { method: "DELETE", headers: { origin } }),
      photoContext(tripId, photoId),
    );

  it("deletes the row and the file, and closes the gap in both orders", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      ids.push(((await (await upload(t.id, webp(index))).json()) as { id: string }).id);
    }
    await prisma.tripPhoto.updateMany({ data: { publishedPosition: 0 }, where: { id: ids[0] } });
    await prisma.tripPhoto.updateMany({ data: { publishedPosition: 1 }, where: { id: ids[1] } });
    await prisma.tripPhoto.updateMany({ data: { publishedPosition: 2 }, where: { id: ids[2] } });
    expect(memory.files.size).toBe(3);

    const response = await remove(t.id, ids[1]!);

    expect(response.status).toBe(204);
    const rows = await prisma.tripPhoto.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => [row.id, row.position, row.publishedPosition])).toEqual([
      [ids[0], 0, 0],
      [ids[2], 1, 1],
    ]);
    expect(memory.files.size).toBe(2);
  });

  it("is OWNER-only and answers 404 for an unknown photo", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const t = await trip(owner.id, [member.id]);
    const [photo] = await seedPhotos(t.id, owner.id, 1);

    signedInAs(member.id);
    expect((await remove(t.id, photo!.id)).status).toBe(403);
    signedInAs(owner.id);
    expect((await remove(t.id, "unknown")).status).toBe(404);
    expect(await prisma.tripPhoto.count()).toBe(1);
  });

  it("still deletes the row when the file cannot be deleted, or the store is off", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    const [a, b] = await seedPhotos(t.id, owner.id, 2);
    signedInAs(owner.id);
    photoStore.storage = {
      ...memory,
      delete: async () => {
        throw new PhotoStorageError("delete", new Error("down"));
      },
    };

    expect((await remove(t.id, a!.id)).status).toBe(204);
    photoStore.enabled = false;
    expect((await remove(t.id, b!.id)).status).toBe(204);
    expect(await prisma.tripPhoto.count()).toBe(0);
  });
});

describe("deleteTrip", () => {
  it("removes the photo rows and deletes every file after the commit", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    signedInAs(owner.id);
    await upload(t.id, webp());
    await upload(t.id, webp(1));
    expect(memory.files.size).toBe(2);

    await deleteTrip(owner.id, t.id);

    expect(await prisma.tripPhoto.count()).toBe(0);
    expect(memory.files.size).toBe(0);
  });

  it("still deletes the Trip when the files cannot be deleted", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    await seedPhotos(t.id, owner.id, 2);
    photoStore.storage = {
      ...memory,
      delete: async () => {
        throw new PhotoStorageError("delete", new Error("down"));
      },
    };

    await deleteTrip(owner.id, t.id);

    expect(await prisma.trip.count({ where: { id: t.id } })).toBe(0);
    expect(await prisma.tripPhoto.count()).toBe(0);
  });
});

describe("member photos and sharing (plan 41 L21)", () => {
  /** Sửa một ảnh với tư cách người đang đăng nhập. */
  const patch = (tripId: string, photoId: string, body: unknown) =>
    patchPhotoRoute(
      json("PATCH", `/api/v1/trips/${tripId}/photos/${photoId}`, body),
      photoContext(tripId, photoId),
    );
  /** Xóa một ảnh với tư cách người đang đăng nhập. */
  const remove = (tripId: string, photoId: string) =>
    deletePhotoRoute(
      new Request(`http://localhost/api/v1/trips/${tripId}/photos/${photoId}`, {
        method: "DELETE",
        headers: { origin },
      }),
      photoContext(tripId, photoId),
    );

  it("keeps a member's photo private until they share it, and lets the owner only turn it off", async () => {
    const [owner, member] = [await user("Owner"), await user("Member")];
    const t = await trip(owner.id, [member.id]);

    signedInAs(member.id);
    const created = await upload(t.id, webp());
    expect(created.status).toBe(201);
    const photo = (await created.json()) as { id: string };
    expect(photo).toMatchObject({ mine: true, addedBy: "Member", shareable: false });

    signedInAs(owner.id);
    const forced = await patch(t.id, photo.id, { shareable: true });
    expect([forced.status, await errorCode(forced)]).toEqual([403, "FORBIDDEN"]);

    signedInAs(member.id);
    const shared = await patch(t.id, photo.id, { shareable: true });
    expect(shared.status).toBe(200);
    expect(await shared.json()).toMatchObject({ shareable: true, caption: null });

    signedInAs(owner.id);
    const hidden = await patch(t.id, photo.id, { shareable: false });
    expect(await hidden.json()).toMatchObject({ shareable: false, mine: false, addedBy: "Member" });
  });

  it("lets members change and delete only their own photos, and the owner any of them", async () => {
    const [owner, member] = [await user("Owner"), await user("Member")];
    const t = await trip(owner.id, [member.id]);
    const [ownerPhoto] = await seedPhotos(t.id, owner.id, 1);
    signedInAs(member.id);
    const mine = (await (await upload(t.id, webp())).json()) as { id: string };
    const second = (await (await upload(t.id, webp())).json()) as { id: string };

    expect((await patch(t.id, ownerPhoto!.id, { caption: "Mine now" })).status).toBe(403);
    expect((await patch(t.id, ownerPhoto!.id, { shareable: false })).status).toBe(403);
    expect((await remove(t.id, ownerPhoto!.id)).status).toBe(403);
    expect((await patch(t.id, mine.id, { caption: "Sunrise" })).status).toBe(200);
    expect((await remove(t.id, mine.id)).status).toBe(204);

    signedInAs(owner.id);
    expect((await remove(t.id, second.id)).status).toBe(204);
    expect(await prisma.tripPhoto.count()).toBe(1);
  });

  it("refuses an empty change and a photo an admin blocked", async () => {
    const owner = await user("Owner");
    const t = await trip(owner.id);
    const [photo] = await seedPhotos(t.id, owner.id, 1);
    signedInAs(owner.id);
    expect((await patch(t.id, photo!.id, {})).status).toBe(400);

    await prisma.tripPhoto.update({
      where: { id: photo!.id },
      data: { shareable: false, publicBlockedAt: new Date() },
    });
    const blocked = await patch(t.id, photo!.id, { shareable: true });
    expect([blocked.status, await errorCode(blocked)]).toEqual([409, "PHOTO_BLOCKED"]);
  });
});
