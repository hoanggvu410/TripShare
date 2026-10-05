import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/liveblocks/server", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in PublicPlan integration test.");
  }),
}));

import { encodePlanDocument, type PlanDocumentSnapshot } from "@/domain/plan/yjs-document";
import { publishPlanSchema } from "@/domain/public-plan/validation";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { banUser, softDeleteUser } from "@/services/auth-service";
import {
  getTripPublication,
  publishPlan,
  unpublishPlan,
  type PublicationServiceDependencies,
} from "@/services/public-plan-service";
import { deleteTrip } from "@/services/trip-service";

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

beforeEach(clearM6Tables);
afterAll(async () => {
  await clearM6Tables();
  await prisma.$disconnect();
});

describe("M6 PostgreSQL PublicPlan publication management", () => {
  it("first-publishes, republishes, unpublishes idempotently, and reactivates one stable row", async () => {
    const { owner, trip, place } = await tripFixture();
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
