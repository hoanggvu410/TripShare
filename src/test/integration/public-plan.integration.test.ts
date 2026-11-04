import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The detail route resolves the optional viewer (likedByMe) through the NextAuth session.
vi.mock("@/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in PublicPlan integration test.");
  }),
}));

import {
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import {
  publicPlanListQuerySchema,
  publishPlanSchema,
} from "@/modules/community/domain/validation";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { GET as getPublicPlanRoute } from "@/app/api/v1/public-plans/[publicPlanId]/route";
import { GET as listPublicPlansRoute } from "@/app/api/v1/public-plans/route";
import { banUser, softDeleteUser } from "@/modules/identity/server";
import {
  getPublicPlan,
  getTripPublication,
  listDestinationSuggestions,
  listPublicPlans,
  publishPlan,
  unpublishPlan,
  type PublicationServiceDependencies,
} from "@/modules/community/server";
import { deleteTrip, getTripForUser, updateTripCover } from "@/modules/trips/server";

const plan: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "day-private-1",
      dayIndex: 1,
      date: "2026-06-10",
      notes: "City day",
      items: [
        {
          id: "item-private-1",
          placeId: "placeholder",
          order: 0,
          startTime: "08:30",
          notes: "Early",
        },
      ],
    },
    {
      id: "day-private-2",
      dayIndex: 2,
      date: "2026-06-11",
      notes: null,
      items: [],
    },
  ],
};

const noProviderSync: PublicationServiceDependencies = {
  sync: async (tripId) => ({ tripId, dayCount: 2 }),
};

async function clearM6Tables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: {
      sourcePublicPlanId: null,
      sourceAuthorId: null,
      sourceAuthorNameSnapshot: null,
    },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

async function user(label: string) {
  return prisma.user.create({
    data: {
      name: label,
      email: `${label.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

async function tripFixture() {
  const owner = await user("Owner");
  const member = await user("Member");
  const outsider = await user("Outsider");
  const trip = await prisma.trip.create({
    data: {
      name: "Private Da Nang",
      description: "Private description",
      destination: "Da Nang",
      startDate: new Date("2026-06-10T00:00:00.000Z"),
      endDate: new Date("2026-06-11T00:00:00.000Z"),
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
        ],
      },
      yjsDocument: { create: { docState: Buffer.from(encodePlanDocument(plan)) } },
    },
  });
  const place = await prisma.place.create({
    data: {
      id: `place-${crypto.randomUUID()}`,
      tripId: trip.id,
      name: "Han Market",
      address: "Da Nang",
      latitude: 16.0678,
      longitude: 108.223,
      category: "market",
      addedBy: owner.id,
    },
  });
  const snapshot: PlanDocumentSnapshot = {
    ...plan,
    days: [
      {
        ...plan.days[0],
        items: [{ ...plan.days[0].items[0], placeId: place.id }],
      },
      plan.days[1],
    ],
  };
  await prisma.yjsDocument.update({
    where: { tripId: trip.id },
    data: { docState: Buffer.from(encodePlanDocument(snapshot)) },
  });
  return { owner, member, outsider, trip, place, snapshot };
}

function metadata(title = "Da Nang highlights") {
  return publishPlanSchema.parse({
    title,
    description: "Food and city highlights",
    destination: "Da Nang",
  });
}

const publicSnapshot = {
  schemaVersion: 1 as const,
  places: [
    {
      key: "place_1",
      name: "Public market",
      address: "Riverfront",
      latitude: 16.0678,
      longitude: 108.223,
      category: "market",
    },
  ],
  days: [
    {
      dayIndex: 1,
      notes: "Public notes",
      items: [{ placeKey: "place_1", order: 0, startTime: "08:30", notes: "Breakfast" }],
    },
  ],
};

interface PublicSeed {
  id: string;
  title: string;
  description?: string | null;
  destination?: string;
  durationDays?: number;
  status?: PublicPlanStatus;
  publishedAt: Date;
  coverKey?: string | null;
}

async function seedPublicPlans(seeds: PublicSeed[]) {
  const author = await user("PublicAuthor");
  const nonce = crypto.randomUUID();
  const trips = seeds.map((seed, index) => ({
    id: `trip-public-${nonce}-${index}`,
    name: `Private source ${index}`,
    description: "Private source description",
    destination: seed.destination ?? "Da Nang",
    startDate: new Date("2026-06-10T00:00:00.000Z"),
    endDate: new Date("2026-06-10T00:00:00.000Z"),
    createdBy: author.id,
  }));
  await prisma.trip.createMany({ data: trips });
  await prisma.publicPlan.createMany({
    data: seeds.map((seed, index) => ({
      id: seed.id,
      sourceTripId: trips[index].id,
      authorId: author.id,
      authorNameSnapshot: "Public Author",
      title: seed.title,
      description: seed.description ?? null,
      destination: seed.destination ?? "Da Nang",
      durationDays: seed.durationDays ?? 1,
      status: seed.status ?? PublicPlanStatus.PUBLISHED,
      snapshot: publicSnapshot,
      publishedAt: seed.publishedAt,
      coverKey: seed.coverKey ?? null,
    })),
  });
  return { author, trips };
}

beforeEach(clearM6Tables);
afterAll(async () => {
  await clearM6Tables();
  await prisma.$disconnect();
});

describe("M6 PostgreSQL PublicPlan publication management", () => {
  it("first-publishes, republishes, unpublishes idempotently, and reactivates one stable row", async () => {
    const { owner, member, trip, place } = await tripFixture();
    // FEAT-01 S8: recorded payments are private Trip accounting and never enter a publication.
    const payment = await prisma.settlementPayment.create({
      data: {
        tripId: trip.id,
        fromUserId: member.id,
        toUserId: owner.id,
        amount: "98765",
        createdBy: member.id,
      },
    });
    const firstTime = new Date("2026-10-04T10:00:00.000Z");
    const first = await publishPlan(owner.id, trip.id, metadata(), {
      ...noProviderSync,
      now: () => firstTime,
    });
    expect(first.created).toBe(true);
    expect(first.publication).toMatchObject({
      title: "Da Nang highlights",
      durationDays: 2,
      status: "PUBLISHED",
      author: { name: "Owner" },
      publishedAt: firstTime.toISOString(),
    });
    expect(first.publication.snapshot.schemaVersion).toBe(1);
    expect(first.publication.snapshot.places[0]).toMatchObject({
      key: "place_1",
      name: "Han Market",
    });
    expect(first.publication.snapshot.days[0].items[0]).toMatchObject({
      placeKey: "place_1",
      startTime: "08:30",
    });
    expect(first.publication).not.toHaveProperty("sourceTripId");
    expect(first.publication).not.toHaveProperty("authorId");
    const serialized = JSON.stringify(first.publication.snapshot);
    expect(serialized).not.toContain(trip.id);
    expect(serialized).not.toContain(place.id);
    expect(serialized).not.toContain("2026-06-10");
    const publicationJson = JSON.stringify(first.publication);
    const persisted = JSON.stringify(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: first.publication.id } }),
    );
    for (const text of [publicationJson, persisted]) {
      expect(text).not.toContain(payment.id);
      expect(text).not.toContain("98765");
    }

    const privateEdit: PlanDocumentSnapshot = {
      ...plan,
      days: [
        {
          ...plan.days[0],
          notes: "Edited after publish",
          items: [{ ...plan.days[0].items[0], placeId: place.id }],
        },
        plan.days[1],
      ],
    };
    await prisma.yjsDocument.update({
      where: { tripId: trip.id },
      data: { docState: Buffer.from(encodePlanDocument(privateEdit)) },
    });
    expect((await getTripPublication(owner.id, trip.id)).snapshot).toEqual(
      first.publication.snapshot,
    );

    const secondTime = new Date("2026-10-04T11:00:00.000Z");
    const second = await publishPlan(owner.id, trip.id, metadata("Updated title"), {
      ...noProviderSync,
      now: () => secondTime,
    });
    expect(second.created).toBe(false);
    expect(second.publication.id).toBe(first.publication.id);
    expect(second.publication.createdAt).toBe(first.publication.createdAt);
    expect(second.publication.title).toBe("Updated title");
    expect(second.publication.publishedAt).toBe(secondTime.toISOString());
    expect(await prisma.publicPlan.count({ where: { sourceTripId: trip.id } })).toBe(1);

    await unpublishPlan(owner.id, trip.id);
    const hidden = await getTripPublication(owner.id, trip.id);
    expect(hidden.status).toBe("UNPUBLISHED");
    expect(hidden.snapshot).toEqual(second.publication.snapshot);
    expect(hidden.publishedAt).toBe(second.publication.publishedAt);
    const hiddenUpdatedAt = hidden.updatedAt;
    await unpublishPlan(owner.id, trip.id);
    expect((await getTripPublication(owner.id, trip.id)).updatedAt).toBe(hiddenUpdatedAt);

    const thirdTime = new Date("2026-10-04T12:00:00.000Z");
    const third = await publishPlan(owner.id, trip.id, metadata("Visible again"), {
      ...noProviderSync,
      now: () => thirdTime,
    });
    expect(third).toMatchObject({
      created: false,
      publication: { id: first.publication.id, status: "PUBLISHED", title: "Visible again" },
    });
  });

  it("copies the Trip cover on publish and republish only (M9-F5)", async () => {
    const { owner, member, trip } = await tripFixture();
    const first = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect(first.publication.coverKey).toBeNull();

    await updateTripCover(owner.id, trip.id, { coverKey: "tropical-beach" });
    expect((await getTripPublication(owner.id, trip.id)).coverKey).toBeNull();
    expect((await getPublicPlan(first.publication.id)).coverKey).toBeNull();

    const second = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect(second.publication).toMatchObject({
      id: first.publication.id,
      coverKey: "tropical-beach",
    });

    // A later private cover change (VIEW mode included) does not reach any public read.
    await prisma.trip.update({ where: { id: trip.id }, data: { planMode: "VIEW" } });
    await updateTripCover(owner.id, trip.id, { coverKey: "santorini" });
    expect(await getTripForUser(member.id, trip.id)).toMatchObject({ coverKey: "santorini" });
    expect((await getTripPublication(owner.id, trip.id)).coverKey).toBe("tropical-beach");
    expect((await getPublicPlan(first.publication.id)).coverKey).toBe("tropical-beach");
    expect(
      (await listPublicPlans(publicPlanListQuerySchema.parse({}))).items.map((item) => [
        item.id,
        item.coverKey,
      ]),
    ).toEqual([[first.publication.id, "tropical-beach"]]);

    const third = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect(third.publication.coverKey).toBe("santorini");
    expect((await getPublicPlan(first.publication.id)).coverKey).toBe("santorini");

    // Clearing the Trip cover and republishing clears the public cover too.
    await updateTripCover(owner.id, trip.id, { coverKey: null });
    expect((await getPublicPlan(first.publication.id)).coverKey).toBe("santorini");
    await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect((await getPublicPlan(first.publication.id)).coverKey).toBeNull();
    expect(await prisma.publicPlan.count({ where: { sourceTripId: trip.id } })).toBe(1);
  });

  it("publishes trip notes from Yjs on publish and republish only (M9-F7)", async () => {
    const { owner, trip, snapshot } = await tripFixture();
    const setNotes = (notes?: string) =>
      prisma.yjsDocument.update({
        where: { tripId: trip.id },
        data: {
          docState: Buffer.from(encodePlanDocument(notes ? { ...snapshot, notes } : snapshot)),
        },
      });

    const first = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect((await getPublicPlan(first.publication.id)).snapshot).not.toHaveProperty("notes");

    await setNotes("- Bring cash\n- Book the boat early");
    expect((await getPublicPlan(first.publication.id)).snapshot).not.toHaveProperty("notes");
    await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect((await getPublicPlan(first.publication.id)).snapshot.notes).toBe(
      "- Bring cash\n- Book the boat early",
    );

    // A later private edit stays private until the next republish.
    await setNotes("Private draft");
    expect((await getPublicPlan(first.publication.id)).snapshot.notes).toBe(
      "- Bring cash\n- Book the boat early",
    );
    await setNotes();
    await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    expect((await getPublicPlan(first.publication.id)).snapshot).not.toHaveProperty("notes");
  });

  it("requires an ACTIVE OWNER and reports a never-published Trip without leaking state", async () => {
    const { owner, member, outsider, trip } = await tripFixture();
    await expect(publishPlan(member.id, trip.id, metadata(), noProviderSync)).rejects.toMatchObject(
      {
        code: "FORBIDDEN",
        status: 403,
      },
    );
    await expect(getTripPublication(member.id, trip.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      publishPlan(outsider.id, trip.id, metadata(), noProviderSync),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    await expect(getTripPublication(owner.id, trip.id)).rejects.toMatchObject({
      code: "PUBLICATION_NOT_FOUND",
      status: 404,
    });
    await expect(unpublishPlan(owner.id, trip.id)).rejects.toMatchObject({
      code: "PUBLICATION_NOT_FOUND",
      status: 404,
    });
    await prisma.user.update({ where: { id: owner.id }, data: { status: UserStatus.BANNED } });
    await expect(publishPlan(owner.id, trip.id, metadata(), noProviderSync)).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
      status: 403,
    });
  });

  it("serializes concurrent first-publish attempts to one publication row", async () => {
    const { owner, trip } = await tripFixture();
    const results = await Promise.all([
      publishPlan(owner.id, trip.id, metadata("First contender"), noProviderSync),
      publishPlan(owner.id, trip.id, metadata("Second contender"), noProviderSync),
    ]);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.publication.id))).toHaveLength(1);
    expect(await prisma.publicPlan.count({ where: { sourceTripId: trip.id } })).toBe(1);
  });

  it("fails closed and preserves the prior publication on provider, projection, or DB failure", async () => {
    const { owner, trip, place } = await tripFixture();
    const original = await publishPlan(owner.id, trip.id, metadata("Original"), noProviderSync);
    await expect(
      publishPlan(owner.id, trip.id, metadata("Provider failed"), {
        sync: async () => {
          throw new Error("provider unavailable");
        },
      }),
    ).rejects.toThrow("provider unavailable");
    expect((await getTripPublication(owner.id, trip.id)).title).toBe("Original");

    await prisma.place.update({ where: { id: place.id }, data: { archivedAt: new Date() } });
    await expect(
      publishPlan(owner.id, trip.id, metadata("Archived reference"), noProviderSync),
    ).rejects.toMatchObject({ code: "INVALID_PUBLICATION_SNAPSHOT", status: 409 });
    expect((await getTripPublication(owner.id, trip.id)).title).toBe("Original");
    await prisma.place.update({ where: { id: place.id }, data: { archivedAt: null } });

    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION fail_m6_publication_update() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'publication update failure'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_m6_publication_update
      BEFORE UPDATE ON "PublicPlan"
      FOR EACH ROW EXECUTE FUNCTION fail_m6_publication_update();
    `);
    try {
      await expect(
        publishPlan(owner.id, trip.id, metadata("Database failed"), noProviderSync),
      ).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`
        DROP TRIGGER IF EXISTS fail_m6_publication_update ON "PublicPlan";
        DROP FUNCTION IF EXISTS fail_m6_publication_update();
      `);
    }
    expect((await getTripPublication(owner.id, trip.id)).title).toBe("Original");
    expect(
      (await prisma.publicPlan.findUniqueOrThrow({ where: { id: original.publication.id } }))
        .status,
    ).toBe(PublicPlanStatus.PUBLISHED);
  });

  it("detaches and hides publication atomically before source Trip deletion", async () => {
    const { owner, trip } = await tripFixture();
    const publication = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    await deleteTrip(owner.id, trip.id);
    expect(await prisma.trip.findUnique({ where: { id: trip.id } })).toBeNull();
    expect(
      await prisma.publicPlan.findUnique({ where: { id: publication.publication.id } }),
    ).toMatchObject({
      sourceTripId: null,
      status: PublicPlanStatus.UNPUBLISHED,
    });

    const next = await tripFixture();
    const nextPublication = await publishPlan(
      next.owner.id,
      next.trip.id,
      metadata(),
      noProviderSync,
    );
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION fail_m6_trip_delete() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'trip delete failure'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_m6_trip_delete
      BEFORE DELETE ON "Trip"
      FOR EACH ROW EXECUTE FUNCTION fail_m6_trip_delete();
    `);
    try {
      await expect(deleteTrip(next.owner.id, next.trip.id)).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`
        DROP TRIGGER IF EXISTS fail_m6_trip_delete ON "Trip";
        DROP FUNCTION IF EXISTS fail_m6_trip_delete();
      `);
    }
    expect(await prisma.trip.findUnique({ where: { id: next.trip.id } })).not.toBeNull();
    expect(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: nextPublication.publication.id } }),
    ).toMatchObject({ sourceTripId: next.trip.id, status: PublicPlanStatus.PUBLISHED });
  });

  it("unpublishes authored plans atomically for DELETED and BANNED account lifecycles", async () => {
    const deleted = await tripFixture();
    const deletedPlan = await publishPlan(
      deleted.owner.id,
      deleted.trip.id,
      metadata(),
      noProviderSync,
    );
    await softDeleteUser(deleted.owner.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: deleted.owner.id } })).toMatchObject({
      status: UserStatus.DELETED,
      passwordHash: null,
    });
    expect(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: deletedPlan.publication.id } }),
    ).toMatchObject({ status: PublicPlanStatus.UNPUBLISHED });

    const banned = await tripFixture();
    const bannedPlan = await publishPlan(
      banned.owner.id,
      banned.trip.id,
      metadata(),
      noProviderSync,
    );
    const originalEmail = banned.owner.email;
    await banUser(banned.owner.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: banned.owner.id } })).toMatchObject({
      status: UserStatus.BANNED,
      email: originalEmail,
    });
    expect(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: bannedPlan.publication.id } }),
    ).toMatchObject({ status: PublicPlanStatus.UNPUBLISHED });
  });

  it("rolls back account lifecycle when publication unpublish fails", async () => {
    const { owner, trip } = await tripFixture();
    const publication = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION fail_m6_lifecycle_publication() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'lifecycle publication failure'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_m6_lifecycle_publication
      BEFORE UPDATE ON "PublicPlan"
      FOR EACH ROW EXECUTE FUNCTION fail_m6_lifecycle_publication();
    `);
    try {
      await expect(banUser(owner.id)).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`
        DROP TRIGGER IF EXISTS fail_m6_lifecycle_publication ON "PublicPlan";
        DROP FUNCTION IF EXISTS fail_m6_lifecycle_publication();
      `);
    }
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).toMatchObject({
      status: UserStatus.ACTIVE,
    });
    expect(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: publication.publication.id } }),
    ).toMatchObject({ status: PublicPlanStatus.PUBLISHED });
  });

  it("never leaves a publication visible after a concurrent author ban", async () => {
    const { owner, trip } = await tripFixture();
    const publication = await publishPlan(owner.id, trip.id, metadata(), noProviderSync);
    await Promise.allSettled([
      publishPlan(owner.id, trip.id, metadata("Concurrent republish"), noProviderSync),
      banUser(owner.id),
    ]);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).toMatchObject({
      status: UserStatus.BANNED,
    });
    expect(
      await prisma.publicPlan.findUniqueOrThrow({ where: { id: publication.publication.id } }),
    ).toMatchObject({ status: PublicPlanStatus.UNPUBLISHED });
  });

  it("enforces PublicPlan database checks independently of service validation", async () => {
    const { owner, trip } = await tripFixture();
    await expect(
      prisma.publicPlan.create({
        data: {
          sourceTripId: trip.id,
          authorId: owner.id,
          authorNameSnapshot: "Owner",
          title: "Invalid duration",
          destination: "Da Nang",
          durationDays: 0,
          snapshot: { schemaVersion: 1, places: [], days: [] },
          publishedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.publicPlan.create({
        data: {
          sourceTripId: null,
          authorId: owner.id,
          authorNameSnapshot: "Owner",
          title: "Invalid visible detached plan",
          destination: "Da Nang",
          durationDays: 1,
          snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, items: [] }] },
          publishedAt: new Date(),
          status: PublicPlanStatus.PUBLISHED,
        },
      }),
    ).rejects.toThrow();
  });

  it("enforces Trip lineage all-or-none and nullable source publication uniqueness", async () => {
    const { owner, trip } = await tripFixture();
    const snapshot = { schemaVersion: 1, places: [], days: [{ dayIndex: 1, items: [] }] };
    const publication = await prisma.publicPlan.create({
      data: {
        sourceTripId: trip.id,
        authorId: owner.id,
        authorNameSnapshot: "Owner",
        title: "Linked publication",
        destination: "Da Nang",
        durationDays: 1,
        snapshot,
        publishedAt: new Date(),
      },
    });

    await expect(
      prisma.publicPlan.create({
        data: {
          sourceTripId: trip.id,
          authorId: owner.id,
          authorNameSnapshot: "Owner",
          title: "Duplicate linked publication",
          destination: "Da Nang",
          durationDays: 1,
          snapshot,
          publishedAt: new Date(),
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.publicPlan.count({ where: { sourceTripId: trip.id } })).toBe(1);

    const hidden = await Promise.all([
      prisma.publicPlan.create({
        data: {
          sourceTripId: null,
          authorId: owner.id,
          authorNameSnapshot: "Owner",
          title: "Detached one",
          destination: "Da Nang",
          durationDays: 1,
          status: PublicPlanStatus.UNPUBLISHED,
          snapshot,
          publishedAt: new Date(),
        },
      }),
      prisma.publicPlan.create({
        data: {
          sourceTripId: null,
          authorId: owner.id,
          authorNameSnapshot: "Owner",
          title: "Detached two",
          destination: "Hue",
          durationDays: 1,
          status: PublicPlanStatus.UNPUBLISHED,
          snapshot,
          publishedAt: new Date(),
        },
      }),
    ]);
    expect(hidden.map((plan) => plan.sourceTripId)).toEqual([null, null]);

    const cloner = await user("Cloner");
    const lineageAuthor = await user("LineageAuthor");
    const invalidTripId = `trip-${crypto.randomUUID()}`;
    await expect(
      prisma.trip.create({
        data: {
          id: invalidTripId,
          name: "Partial lineage",
          destination: "Da Nang",
          startDate: new Date("2026-07-01T00:00:00.000Z"),
          endDate: new Date("2026-07-01T00:00:00.000Z"),
          createdBy: cloner.id,
          sourcePublicPlanId: publication.id,
          sourceAuthorId: lineageAuthor.id,
          sourceAuthorNameSnapshot: null,
        },
      }),
    ).rejects.toThrow();
    expect(await prisma.trip.findUnique({ where: { id: invalidTripId } })).toBeNull();

    const clone = await prisma.trip.create({
      data: {
        name: "Complete lineage",
        destination: "Da Nang",
        startDate: new Date("2026-07-01T00:00:00.000Z"),
        endDate: new Date("2026-07-01T00:00:00.000Z"),
        createdBy: cloner.id,
        sourcePublicPlanId: publication.id,
        sourceAuthorId: lineageAuthor.id,
        sourceAuthorNameSnapshot: "Original author",
      },
    });
    expect(clone).toMatchObject({
      sourcePublicPlanId: publication.id,
      sourceAuthorId: lineageAuthor.id,
      sourceAuthorNameSnapshot: "Original author",
    });
  });

  it("enforces Restrict FKs for publication sources, authors, and clone lineage", async () => {
    const { owner, trip } = await tripFixture();
    const snapshot = { schemaVersion: 1, places: [], days: [{ dayIndex: 1, items: [] }] };
    const publication = await prisma.publicPlan.create({
      data: {
        sourceTripId: trip.id,
        authorId: owner.id,
        authorNameSnapshot: "Owner",
        title: "Restrict source",
        destination: "Da Nang",
        durationDays: 1,
        snapshot,
        publishedAt: new Date(),
      },
    });

    await expect(prisma.trip.delete({ where: { id: trip.id } })).rejects.toThrow();
    expect(await prisma.trip.findUnique({ where: { id: trip.id } })).not.toBeNull();
    expect(await prisma.publicPlan.findUnique({ where: { id: publication.id } })).toMatchObject({
      sourceTripId: trip.id,
    });

    const publicationOnlyAuthor = await user("PublicationOnlyAuthor");
    const detached = await prisma.publicPlan.create({
      data: {
        sourceTripId: null,
        authorId: publicationOnlyAuthor.id,
        authorNameSnapshot: "Publication author",
        title: "Detached authored publication",
        destination: "Hue",
        durationDays: 1,
        status: PublicPlanStatus.UNPUBLISHED,
        snapshot,
        publishedAt: new Date(),
      },
    });
    await expect(prisma.user.delete({ where: { id: publicationOnlyAuthor.id } })).rejects.toThrow();
    expect(
      await prisma.user.findUnique({ where: { id: publicationOnlyAuthor.id } }),
    ).not.toBeNull();
    expect(await prisma.publicPlan.findUnique({ where: { id: detached.id } })).not.toBeNull();

    const cloner = await user("RestrictCloner");
    const lineageAuthor = await user("RestrictLineageAuthor");
    const clone = await prisma.trip.create({
      data: {
        name: "Clone lineage",
        destination: "Da Nang",
        startDate: new Date("2026-07-01T00:00:00.000Z"),
        endDate: new Date("2026-07-01T00:00:00.000Z"),
        createdBy: cloner.id,
        sourcePublicPlanId: publication.id,
        sourceAuthorId: lineageAuthor.id,
        sourceAuthorNameSnapshot: "Lineage author",
      },
    });
    await expect(prisma.publicPlan.delete({ where: { id: publication.id } })).rejects.toThrow();
    await expect(prisma.user.delete({ where: { id: lineageAuthor.id } })).rejects.toThrow();
    expect(await prisma.trip.findUnique({ where: { id: clone.id } })).toMatchObject({
      sourcePublicPlanId: publication.id,
      sourceAuthorId: lineageAuthor.id,
    });
    expect(await prisma.publicPlan.findUnique({ where: { id: publication.id } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: lineageAuthor.id } })).not.toBeNull();
  });
});

describe("M7 PostgreSQL public PublicPlan reads", () => {
  it("suggests the most-published PUBLISHED destinations, then the fallback list (M9-F7)", async () => {
    expect(await listDestinationSuggestions()).toEqual(["Đà Nẵng", "Hội An", "Tokyo", "Paris"]);
    const at = (day: number) => new Date(`2026-10-${String(day).padStart(2, "0")}T08:00:00.000Z`);
    await seedPublicPlans([
      {
        id: "s-kyoto-1",
        title: "Kyoto 1",
        destination: "kyoto, japan",
        durationDays: 2,
        publishedAt: at(1),
      },
      {
        id: "s-kyoto-2",
        title: "Kyoto 2",
        destination: "Kyoto, Japan",
        durationDays: 2,
        publishedAt: at(5),
      },
      { id: "s-hue", title: "Hue", destination: "Hue", durationDays: 1, publishedAt: at(3) },
      {
        id: "s-hidden",
        title: "Hidden",
        destination: "Secret Island",
        durationDays: 1,
        status: PublicPlanStatus.UNPUBLISHED,
        publishedAt: at(9),
      },
    ]);
    // Grouped case-insensitively with the latest spelling, ordered by count; hidden plans excluded.
    expect(await listDestinationSuggestions()).toEqual([
      "Kyoto, Japan",
      "Hue",
      "Đà Nẵng",
      "Hội An",
    ]);
  });

  it("serves anonymous allowlisted list results with full-text and combined exact filters", async () => {
    const publishedAt = new Date("2026-10-06T08:00:00.000Z");
    await seedPublicPlans([
      {
        id: "plan-lanterns",
        title: "Hoi An lantern walk",
        description: "A riverside evening route",
        destination: "Da Nang",
        durationDays: 3,
        publishedAt,
      },
      {
        id: "plan-wrong-duration",
        title: "Lantern riverside tour",
        destination: "Da Nang",
        durationDays: 2,
        publishedAt,
      },
      {
        id: "plan-hidden",
        title: "Lantern riverside hidden",
        destination: "Da Nang",
        durationDays: 3,
        status: PublicPlanStatus.UNPUBLISHED,
        publishedAt,
      },
      {
        id: "plan-other-destination",
        title: "Lantern riverside Hue",
        destination: "Hue",
        durationDays: 3,
        publishedAt,
      },
    ]);

    const response = await listPublicPlansRoute(
      new Request(
        "http://localhost/api/v1/public-plans?q=lantern+riverside&destination=da+nang&durationDays=3",
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      items: [
        {
          id: "plan-lanterns",
          title: "Hoi An lantern walk",
          description: "A riverside evening route",
          destination: "Da Nang",
          durationDays: 3,
          author: { name: "Public Author" },
          publishedAt: publishedAt.toISOString(),
          coverKey: null,
          coverPhoto: null,
          engagement: { likeCount: 0, viewCount: 0, commentCount: 0, cloneCount: 0 },
        },
      ],
      nextCursor: null,
    });
    expect(body.items[0]).not.toHaveProperty("snapshot");
    expect(body.items[0]).not.toHaveProperty("status");
    expect(body.items[0]).not.toHaveProperty("sourceTripId");
    expect(body.items[0]).not.toHaveProperty("authorId");
  });

  it("returns the stored coverKey in anonymous list and detail reads (M9-F5)", async () => {
    const publishedAt = new Date("2026-10-06T08:00:00.000Z");
    await seedPublicPlans([
      { id: "plan-with-cover", title: "Covered", publishedAt, coverKey: "coral-sea" },
      {
        id: "plan-removed-cover",
        title: "Removed cover",
        publishedAt: new Date("2026-10-06T07:00:00.000Z"),
        coverKey: "removed-from-catalog",
      },
      {
        id: "plan-without-cover",
        title: "Plain",
        publishedAt: new Date("2026-10-06T06:00:00.000Z"),
      },
    ]);

    const list = await listPublicPlansRoute(new Request("http://localhost/api/v1/public-plans"));
    expect(list.status).toBe(200);
    const listBody = await list.json();
    expect(
      listBody.items.map((item: { id: string; coverKey: string | null }) => [
        item.id,
        item.coverKey,
      ]),
    ).toEqual([
      ["plan-with-cover", "coral-sea"],
      ["plan-removed-cover", "removed-from-catalog"],
      ["plan-without-cover", null],
    ]);
    expect(Object.keys(listBody.items[0]).sort()).toEqual(
      [
        "author",
        "coverKey",
        "coverPhoto",
        "description",
        "destination",
        "durationDays",
        "engagement",
        "id",
        "publishedAt",
        "title",
      ].sort(),
    );

    const detail = await getPublicPlanRoute(new Request("http://localhost"), {
      params: Promise.resolve({ publicPlanId: "plan-with-cover" }),
    });
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody).toMatchObject({ id: "plan-with-cover", coverKey: "coral-sea" });
    expect(detailBody).not.toHaveProperty("sourceTripId");
    expect(detailBody).not.toHaveProperty("authorId");
    expect(detailBody).not.toHaveProperty("status");
  });

  it("uses deterministic latest keyset pagination without duplicates and default limit 20", async () => {
    const sameTime = new Date("2026-10-06T08:00:00.000Z");
    await seedPublicPlans(
      Array.from({ length: 21 }, (_, index) => ({
        id: `plan-page-${String(index).padStart(2, "0")}`,
        title: `Plan ${index}`,
        publishedAt: sameTime,
      })),
    );

    const first = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    expect(first.items).toHaveLength(20);
    expect(first.items[0].id).toBe("plan-page-20");
    expect(first.items[19].id).toBe("plan-page-01");
    expect(first.nextCursor).not.toBeNull();

    const second = await listPublicPlans(
      publicPlanListQuerySchema.parse({ cursor: first.nextCursor ?? undefined }),
    );
    expect(second.items.map((item) => item.id)).toEqual(["plan-page-00"]);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((item) => item.id))).toHaveLength(21);
  });

  it("returns VALIDATION_ERROR for invalid numeric queries and INVALID_CURSOR for bad cursors", async () => {
    for (const query of ["durationDays=0", "durationDays=1.5", "limit=0", "limit=51"]) {
      const response = await listPublicPlansRoute(
        new Request(`http://localhost/api/v1/public-plans?${query}`),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }

    const response = await listPublicPlansRoute(
      new Request("http://localhost/api/v1/public-plans?cursor=not%2Bbase64url"),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "INVALID_CURSOR", message: "The pagination cursor is invalid." },
    });
  });

  it("returns only persisted published detail and makes hidden and missing plans indistinguishable", async () => {
    const publishedAt = new Date("2026-10-06T08:00:00.000Z");
    await seedPublicPlans([
      { id: "plan-visible-detail", title: "Visible", publishedAt },
      {
        id: "plan-hidden-detail",
        title: "Hidden",
        status: PublicPlanStatus.UNPUBLISHED,
        publishedAt,
      },
    ]);

    const response = await getPublicPlanRoute(new Request("http://localhost"), {
      params: Promise.resolve({ publicPlanId: "plan-visible-detail" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: "plan-visible-detail",
      title: "Visible",
      description: null,
      destination: "Da Nang",
      durationDays: 1,
      author: { name: "Public Author" },
      publishedAt: publishedAt.toISOString(),
      coverKey: null,
      coverPhoto: null,
      photos: [],
      engagement: { likeCount: 0, viewCount: 0, commentCount: 0, cloneCount: 0 },
      likedByMe: null,
      snapshot: publicSnapshot,
    });

    for (const publicPlanId of ["plan-hidden-detail", "plan-missing-detail"]) {
      const hidden = await getPublicPlanRoute(new Request("http://localhost"), {
        params: Promise.resolve({ publicPlanId }),
      });
      expect(hidden.status).toBe(404);
      expect(await hidden.json()).toEqual({
        error: { code: "PUBLIC_PLAN_NOT_FOUND", message: "Public plan was not found." },
      });
    }
    await expect(getPublicPlan("plan-hidden-detail")).rejects.toMatchObject({
      code: "PUBLIC_PLAN_NOT_FOUND",
      status: 404,
    });

    await prisma.publicPlan.update({
      where: { id: "plan-visible-detail" },
      data: { snapshot: { schemaVersion: 2, privateTripId: "must-not-leak" } },
    });
    const malformed = await getPublicPlanRoute(new Request("http://localhost"), {
      params: Promise.resolve({ publicPlanId: "plan-visible-detail" }),
    });
    expect(malformed.status).toBe(500);
    expect(await malformed.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
    });
  });

  it("moves a republished plan to the front of latest ordering", async () => {
    await seedPublicPlans([
      {
        id: "plan-originally-old",
        title: "Old",
        publishedAt: new Date("2026-10-06T08:00:00.000Z"),
      },
      {
        id: "plan-originally-new",
        title: "New",
        publishedAt: new Date("2026-10-06T09:00:00.000Z"),
      },
    ]);
    expect(
      (await listPublicPlans(publicPlanListQuerySchema.parse({}))).items.map((item) => item.id),
    ).toEqual(["plan-originally-new", "plan-originally-old"]);

    await prisma.publicPlan.update({
      where: { id: "plan-originally-old" },
      data: { publishedAt: new Date("2026-10-06T10:00:00.000Z") },
    });
    expect(
      (await listPublicPlans(publicPlanListQuerySchema.parse({}))).items.map((item) => item.id),
    ).toEqual(["plan-originally-old", "plan-originally-new"]);
  });
});
