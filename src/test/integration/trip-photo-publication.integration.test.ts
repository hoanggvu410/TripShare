import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/identity/server/auth", () => ({ auth: vi.fn(async () => null) }));
// Plan 36 G-D6: which committed changes clear the static /plans/[id] page.
const { revalidatePublicPlanPage } = vi.hoisted(() => ({ revalidatePublicPlanPage: vi.fn() }));
vi.mock("@/shared/cache/public-plan-page", () => ({ revalidatePublicPlanPage }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in photo publication integration test.");
  }),
}));

import { TripRole } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { clonePublicPlanSchema } from "@/modules/community/domain/validation";
import {
  clonePublicPlan,
  createPublicPlanComment,
  deletePublicPlanComment,
  getPublicPlan,
  getTripPublication,
  listPublicPlans,
  publishPlan,
  unpublishPlan,
} from "@/modules/community/server";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import {
  deleteTrip,
  deleteTripPhoto,
  getTripForUser,
  listTripsForUser,
  reorderTripPhotos,
  updateTripPhoto,
} from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { createMemoryPhotoStorage } from "@/shared/storage/photo-storage";

const storage = createMemoryPhotoStorage();

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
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

async function trip(ownerId: string) {
  return prisma.trip.create({
    data: {
      name: "Photo trip",
      destination: "Hoi An",
      startDate: new Date("2026-12-12T00:00:00.000Z"),
      endDate: new Date("2026-12-12T00:00:00.000Z"),
      createdBy: ownerId,
      coverKey: "santorini",
      members: { create: [{ userId: ownerId, role: TripRole.OWNER }] },
      yjsDocument: {
        create: {
          docState: Buffer.from(
            encodePlanDocument({
              schemaVersion: 1,
              days: [{ id: "day-1", dayIndex: 1, date: "2026-12-12", notes: null, items: [] }],
            }),
          ),
        },
      },
    },
  });
}

async function addPhoto(tripId: string, uploadedBy: string, name: string, position: number) {
  return prisma.tripPhoto.create({
    data: {
      tripId,
      uploadedBy,
      storageKey: `trips/${tripId}/${name}.webp`,
      url: `https://photos.test/${name}.webp`,
      caption: name === "a" ? "Alpha" : null,
      contentType: "image/webp",
      sizeBytes: 1000,
      width: 1600,
      height: 1200,
      position,
    },
  });
}

const publish = (userId: string, tripId: string) =>
  publishPlan(
    userId,
    tripId,
    { title: "A plan", description: null, destination: "Hoi An", showSpend: true },
    { sync: async (id) => ({ tripId: id, dayCount: 1 }) },
  );

async function fixture(photoNames: string[] = ["a", "b", "c"]) {
  const owner = await user("Owner");
  const t = await trip(owner.id);
  const photos = [];
  for (const [index, name] of photoNames.entries()) {
    photos.push(await addPhoto(t.id, owner.id, name, index));
  }
  return { owner, trip: t, photos };
}

const urls = (photos: Array<{ url: string }>) => photos.map((photo) => photo.url);
const url = (name: string) => `https://photos.test/${name}.webp`;
const listQuery = publicPlanListQuerySchema.parse({});

beforeEach(clearTables);
afterEach(() => {
  vi.restoreAllMocks();
  revalidatePublicPlanPage.mockReset();
});
afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("publishing trip photos (Wave D)", () => {
  it("makes every photo public in the Trip's order, and the first one the cover", async () => {
    const { owner, trip: t, photos } = await fixture();
    const [a, b, c] = photos;
    await reorderTripPhotos(owner.id, t.id, [c!.id, a!.id, b!.id]);

    const { publication } = await publish(owner.id, t.id);

    expect(publication.publishedPhotoIds).toEqual([c!.id, a!.id, b!.id]);
    const rows = await prisma.tripPhoto.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => [row.id, row.position, row.publishedPosition])).toEqual([
      [c!.id, 0, 0],
      [a!.id, 1, 1],
      [b!.id, 2, 2],
    ]);
    const detail = await getPublicPlan(publication.id);
    expect(urls(detail.photos)).toEqual([url("c"), url("a"), url("b")]);
    expect(detail.coverPhoto).toEqual(detail.photos[0]);
    const list = await listPublicPlans(listQuery);
    expect(list.items[0]?.coverPhoto?.url).toBe(url("c"));
    expect((await getTripPublication(owner.id, t.id)).publishedPhotoIds).toEqual([
      c!.id,
      a!.id,
      b!.id,
    ]);
  });

  it("exposes only url, size and caption, never an id, the uploader or a storage key", async () => {
    const { owner, trip: t } = await fixture();
    const { publication } = await publish(owner.id, t.id);

    const detail = await getPublicPlan(publication.id);
    const list = await listPublicPlans(listQuery);

    expect(Object.keys(detail.photos[0]!).sort()).toEqual(["caption", "height", "url", "width"]);
    expect(detail.photos[0]).toEqual({
      url: url("a"),
      width: 1600,
      height: 1200,
      caption: "Alpha",
    });
    const everything = JSON.stringify([detail, list]);
    for (const secret of ["storageKey", "uploadedBy", "trips/", owner.id, t.id]) {
      expect(everything).not.toContain(secret);
    }
  });

  it("shows no photos for a plan whose Trip has none", async () => {
    const { owner, trip: t } = await fixture([]);
    const { publication } = await publish(owner.id, t.id);

    const detail = await getPublicPlan(publication.id);

    expect(detail.photos).toEqual([]);
    expect(detail.coverPhoto).toBeNull();
    expect(detail.coverKey).toBe("santorini");
    expect(publication.publishedPhotoIds).toEqual([]);
    expect((await listPublicPlans(listQuery)).items[0]?.coverPhoto).toBeNull();
  });

  it("keeps later additions and reorders private until the next publish", async () => {
    const { owner, trip: t, photos } = await fixture(["a", "b"]);
    const { publication } = await publish(owner.id, t.id);

    const added = await addPhoto(t.id, owner.id, "d", 2);
    await reorderTripPhotos(owner.id, t.id, [photos[1]!.id, photos[0]!.id, added.id]);

    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual([url("a"), url("b")]);
    expect((await getTripPublication(owner.id, t.id)).publishedPhotoIds).toEqual([
      photos[0]!.id,
      photos[1]!.id,
    ]);

    await publish(owner.id, t.id);

    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual([
      url("b"),
      url("a"),
      url("d"),
    ]);
  });

  it("removes a deleted photo from the public plan at once and closes the gap", async () => {
    const { owner, trip: t, photos } = await fixture();
    const { publication } = await publish(owner.id, t.id);

    await deleteTripPhoto(owner.id, t.id, photos[0]!.id, { storage });

    const detail = await getPublicPlan(publication.id);
    expect(urls(detail.photos)).toEqual([url("b"), url("c")]);
    expect((await listPublicPlans(listQuery)).items[0]?.coverPhoto?.url).toBe(url("b"));
    expect((await getTripPublication(owner.id, t.id)).publishedPhotoIds).toEqual([
      photos[1]!.id,
      photos[2]!.id,
    ]);
    const rows = await prisma.tripPhoto.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => [row.position, row.publishedPosition])).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it("hides the photos with an unpublished plan and brings them back on republish", async () => {
    const { owner, trip: t } = await fixture();
    const { publication } = await publish(owner.id, t.id);

    await unpublishPlan(owner.id, t.id);

    await expect(getPublicPlan(publication.id)).rejects.toMatchObject({
      code: "PUBLIC_PLAN_NOT_FOUND",
    });
    expect((await listPublicPlans(listQuery)).items).toEqual([]);

    await publish(owner.id, t.id);
    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual([
      url("a"),
      url("b"),
      url("c"),
    ]);
  });

  it("loads the covers of a whole Explore page with one photo query", async () => {
    const owner = await user("Owner");
    const queries = vi.spyOn(prisma, "$queryRaw");
    async function listCalls() {
      queries.mockClear();
      await listPublicPlans(listQuery);
      return queries.mock.calls.length;
    }
    const first = await trip(owner.id);
    await addPhoto(first.id, owner.id, "a", 0);
    await publish(owner.id, first.id);
    const callsForOnePlan = await listCalls();

    for (const name of ["x", "y", "z"]) {
      const other = await trip(owner.id);
      await addPhoto(other.id, owner.id, name, 0);
      await publish(owner.id, other.id);
    }

    expect(await listCalls()).toBe(callsForOnePlan);
    const items = (await listPublicPlans(listQuery)).items;
    expect(items.map((item) => item.coverPhoto?.url).sort()).toEqual(
      [url("a"), url("x"), url("y"), url("z")].sort(),
    );
  });
});

describe("Trip cover photo (Wave D)", () => {
  it("puts the first photo on the Trip DTOs and null when there is none", async () => {
    const { owner, trip: t, photos } = await fixture(["a", "b"]);
    const empty = await trip(owner.id);

    expect((await getTripForUser(owner.id, t.id)).coverPhoto).toEqual({
      url: url("a"),
      width: 1600,
      height: 1200,
      caption: "Alpha",
    });
    expect((await getTripForUser(owner.id, empty.id)).coverPhoto).toBeNull();
    const listed = await listTripsForUser(owner.id);
    expect(listed.find((item) => item.id === t.id)?.coverPhoto?.url).toBe(url("a"));
    expect(listed.find((item) => item.id === empty.id)?.coverPhoto).toBeNull();

    await reorderTripPhotos(owner.id, t.id, [photos[1]!.id, photos[0]!.id]);
    expect((await getTripForUser(owner.id, t.id)).coverPhoto?.url).toBe(url("b"));
  });
});

describe("cloning a plan with photos", () => {
  it("does not copy the photos but keeps the catalog cover", async () => {
    const { owner, trip: t } = await fixture();
    const { publication } = await publish(owner.id, t.id);
    const cloner = await user("Cloner");

    const clone = await clonePublicPlan(
      cloner.id,
      publication.id,
      clonePublicPlanSchema.parse({ startDate: "2027-01-10" }),
    );

    expect((await prisma.trip.findUniqueOrThrow({ where: { id: clone.id } })).coverKey).toBe(
      "santorini",
    );
    expect(await prisma.tripPhoto.count({ where: { tripId: clone.id } })).toBe(0);
    expect((await getTripForUser(cloner.id, clone.id)).coverPhoto).toBeNull();
    expect(await prisma.tripPhoto.count({ where: { tripId: t.id } })).toBe(3);
  });
});

describe("static public plan page refresh (plan 36 G-D6)", () => {
  it("clears the page after publish, a public photo's caption change or deletion, unpublish and Trip deletion", async () => {
    const { owner, trip: t, photos } = await fixture(["a", "b"]);
    const { publication } = await publish(owner.id, t.id);
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    revalidatePublicPlanPage.mockReset();
    await updateTripPhoto(owner.id, t.id, photos[0]!.id, { caption: "New caption" });
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    revalidatePublicPlanPage.mockReset();
    await deleteTripPhoto(owner.id, t.id, photos[1]!.id, { storage });
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    revalidatePublicPlanPage.mockReset();
    await unpublishPlan(owner.id, t.id);
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    revalidatePublicPlanPage.mockReset();
    await deleteTrip(owner.id, t.id);
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);
  });

  it("clears the page when a comment is posted or deleted, once per real change (V1 M1)", async () => {
    const { owner, trip: t } = await fixture(["a"]);
    const { publication } = await publish(owner.id, t.id);
    const reader = await user("Reader");
    revalidatePublicPlanPage.mockReset();

    const comment = await createPublicPlanComment(reader.id, publication.id, { content: "Nice" });
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    revalidatePublicPlanPage.mockReset();
    await deletePublicPlanComment(owner.id, publication.id, comment.id);
    expect(revalidatePublicPlanPage.mock.calls).toEqual([[publication.id]]);

    // Deleting it again changes nothing.
    revalidatePublicPlanPage.mockReset();
    await deletePublicPlanComment(reader.id, publication.id, comment.id);
    expect(revalidatePublicPlanPage).not.toHaveBeenCalled();
  });

  it("leaves the cache alone for a photo that is not public yet", async () => {
    const { owner, trip: t } = await fixture(["a"]);
    await publish(owner.id, t.id);
    const later = await addPhoto(t.id, owner.id, "later", 1);
    revalidatePublicPlanPage.mockReset();
    await updateTripPhoto(owner.id, t.id, later.id, { caption: "Private" });
    await deleteTripPhoto(owner.id, t.id, later.id, { storage });
    expect(revalidatePublicPlanPage).not.toHaveBeenCalled();
  });
});

describe("sharing each photo (plan 41 L21)", () => {
  it("publishes only shareable photos, without gaps, and the first of them is the cover", async () => {
    const { owner, trip: t, photos } = await fixture();
    await updateTripPhoto(owner.id, t.id, photos[0]!.id, { shareable: false });

    const { publication } = await publish(owner.id, t.id);

    expect(publication.publishedPhotoIds).toEqual([photos[1]!.id, photos[2]!.id]);
    const detail = await getPublicPlan(publication.id);
    expect(urls(detail.photos)).toEqual([url("b"), url("c")]);
    expect((await listPublicPlans(listQuery)).items[0]?.coverPhoto?.url).toBe(url("b"));
  });

  it("takes a photo off Explore at once, and puts it back only at the next publish", async () => {
    const { owner, trip: t, photos } = await fixture();
    const { publication } = await publish(owner.id, t.id);
    revalidatePublicPlanPage.mockReset();

    await updateTripPhoto(owner.id, t.id, photos[0]!.id, { shareable: false });
    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual([url("b"), url("c")]);
    expect(revalidatePublicPlanPage).toHaveBeenCalledWith(publication.id);

    await updateTripPhoto(owner.id, t.id, photos[0]!.id, { shareable: true });
    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual([url("b"), url("c")]);

    await publish(owner.id, t.id);
    expect(urls((await getPublicPlan(publication.id)).photos)).toEqual(["a", "b", "c"].map(url));
  });
});
