import { Client } from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in clone integration test.");
  }),
}));

import { POST as clonePublicPlanRoute } from "@/app/api/v1/public-plans/[publicPlanId]/clone/route";
import {
  decodePlanSnapshot,
  encodePlanDocument,
} from "@/modules/collaboration/domain/yjs-document";
import { clonePublicPlanSchema } from "@/modules/community/domain/validation";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { banUser } from "@/modules/identity/server";
import { clonePublicPlan } from "@/modules/community/server";
import { getTripForUser } from "@/modules/trips/server";

const publicSnapshot = {
  schemaVersion: 1 as const,
  places: [
    {
      key: "place_1",
      name: "Han Market",
      address: "119 Tran Phu",
      latitude: 16.0678,
      longitude: 108.223,
      category: "market",
    },
    {
      key: "place_2",
      name: "My Khe Beach",
      address: null,
      latitude: 16.0544,
      longitude: 108.2461,
      category: null,
    },
  ],
  days: [
    {
      dayIndex: 1,
      notes: "Arrival day",
      items: [{ placeKey: "place_1", order: 0, startTime: "08:30", notes: "Breakfast" }],
    },
    { dayIndex: 2, notes: null, items: [] },
    {
      dayIndex: 3,
      notes: "Beach day",
      items: [
        { placeKey: "place_2", order: 0, startTime: "19:05", notes: null },
        { placeKey: "place_1", order: 1, startTime: null, notes: "Return visit" },
      ],
    },
  ],
};

async function clearM8Tables() {
  await prisma.expenseSplit.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.comment.deleteMany();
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

async function user(name: string, status: UserStatus = UserStatus.ACTIVE) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      status,
    },
  });
}

async function sourceFixture(status: PublicPlanStatus = PublicPlanStatus.PUBLISHED) {
  const author = await user("Original Author");
  const sourceMember = await user("Source Member");
  const sourceTrip = await prisma.trip.create({
    data: {
      name: "Private source",
      description: "Private description must not be authoritative",
      destination: "Private destination",
      startDate: new Date("2025-01-01T00:00:00.000Z"),
      endDate: new Date("2025-01-03T00:00:00.000Z"),
      currency: "EUR",
      createdBy: author.id,
      members: {
        create: [
          { userId: author.id, role: TripRole.OWNER },
          { userId: sourceMember.id, role: TripRole.MEMBER },
        ],
      },
      yjsDocument: {
        create: {
          docState: Buffer.from(encodePlanDocument({ schemaVersion: 1, days: [] })),
        },
      },
    },
  });
  const privatePlace = await prisma.place.create({
    data: {
      tripId: sourceTrip.id,
      name: "Private source place",
      latitude: 1,
      longitude: 1,
      addedBy: author.id,
    },
  });
  await prisma.comment.create({
    data: { placeId: privatePlace.id, userId: sourceMember.id, content: "Private comment" },
  });
  await prisma.expense.create({
    data: {
      tripId: sourceTrip.id,
      paidBy: author.id,
      createdBy: author.id,
      amount: 100,
      description: "Private expense",
      splitType: "EQUAL",
      expenseDate: new Date("2025-01-01T00:00:00.000Z"),
    },
  });
  const publication = await prisma.publicPlan.create({
    data: {
      sourceTripId: sourceTrip.id,
      authorId: author.id,
      authorNameSnapshot: "Original Author Snapshot",
      title: "Three days in Da Nang",
      description: "Public description",
      destination: "Da Nang",
      durationDays: 3,
      status,
      snapshot: publicSnapshot,
      publishedAt: new Date("2026-10-09T00:00:00.000Z"),
    },
  });
  return { author, sourceMember, sourceTrip, privatePlace, publication };
}

function rawCloneRequest(publicPlanId: string, body: string) {
  return clonePublicPlanRoute(
    new Request(`http://localhost/api/v1/public-plans/${publicPlanId}/clone`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: new URL(getAuthEnvironment().APP_URL).origin,
      },
      body,
    }),
    { params: Promise.resolve({ publicPlanId }) },
  );
}

function cloneRequest(publicPlanId: string, body: unknown) {
  return rawCloneRequest(publicPlanId, JSON.stringify(body));
}

async function waitForBlockedSessions(
  observer: Client,
  rootBlockerProcessId: number,
  minimumCount: number,
) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await observer.query<{ blockedCount: number }>(
      `WITH RECURSIVE "blockingChain"("processId") AS (
         SELECT activity.pid
         FROM pg_stat_activity AS activity
         WHERE $1::int = ANY(pg_blocking_pids(activity.pid))
         UNION
         SELECT activity.pid
         FROM pg_stat_activity AS activity
         JOIN "blockingChain" AS blocker
           ON blocker."processId" = ANY(pg_blocking_pids(activity.pid))
       )
       SELECT COUNT(*)::int AS "blockedCount" FROM "blockingChain"`,
      [rootBlockerProcessId],
    );
    if ((result.rows[0]?.blockedCount ?? 0) >= minimumCount) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${minimumCount} blocked PostgreSQL sessions.`);
}

beforeEach(async () => {
  authMock.mockReset();
  await clearM8Tables();
});

afterAll(async () => {
  await clearM8Tables();
  await prisma.$disconnect();
});

describe("M8 PostgreSQL PublicPlan clone", () => {
  it("returns 401 anonymously and the same 404 for missing and hidden sources", async () => {
    const { publication } = await sourceFixture(PublicPlanStatus.UNPUBLISHED);
    const cloner = await user("Cloner");

    authMock.mockResolvedValue(null);
    const anonymous = await cloneRequest(publication.id, { startDate: "2027-01-01" });
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: "AUTH_REQUIRED" } });

    authMock.mockResolvedValue({ user: { id: cloner.id } });
    for (const publicPlanId of [publication.id, "missing-public-plan"]) {
      const response = await cloneRequest(publicPlanId, { startDate: "2027-01-01" });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: { code: "PUBLIC_PLAN_NOT_FOUND", message: "Public plan was not found." },
      });
    }
  });

  it("strictly validates the bounded route body", async () => {
    const { publication } = await sourceFixture();
    const cloner = await user("Cloner");
    authMock.mockResolvedValue({ user: { id: cloner.id } });

    const malformed = await rawCloneRequest(publication.id, '{"startDate":');
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: "INVALID_JSON" } });

    for (const body of [
      {},
      { startDate: "2027-02-29" },
      { startDate: "2027-01-01", name: " " },
      { startDate: "2027-01-01", currency: "ZZZ" },
      { startDate: "2027-01-01", destination: "Hoi An" },
    ]) {
      const response = await cloneRequest(publication.id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
    expect(await prisma.trip.count({ where: { sourcePublicPlanId: publication.id } })).toBe(0);
  });

  it("atomically creates an independent defaulted graph whose Yjs and read model match", async () => {
    const { author, sourceMember, sourceTrip, privatePlace, publication } = await sourceFixture();
    const cloner = await user("Cloner");
    // FEAT-01 S8: a recorded payment on the source Trip must never reach the clone.
    const sourcePayment = await prisma.settlementPayment.create({
      data: {
        tripId: sourceTrip.id,
        fromUserId: sourceMember.id,
        toUserId: author.id,
        amount: "4321.5",
        createdBy: sourceMember.id,
      },
    });
    authMock.mockResolvedValue({ user: { id: cloner.id } });

    const response = await cloneRequest(publication.id, { startDate: "2027-12-30" });
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result).toMatchObject({
      name: "Three days in Da Nang",
      destination: "Da Nang",
      startDate: "2027-12-30",
      endDate: "2028-01-01",
      currency: "VND",
      planMode: "EDIT",
      currentUserRole: "OWNER",
      attribution: {
        publicPlanId: publication.id,
        authorName: "Original Author Snapshot",
        publicLinkAvailable: true,
      },
    });

    const clone = await prisma.trip.findUniqueOrThrow({
      where: { id: result.id },
      include: {
        members: true,
        places: { orderBy: { name: "asc" } },
        itineraries: {
          orderBy: { dayIndex: "asc" },
          include: { items: { orderBy: { order: "asc" } } },
        },
        yjsDocument: true,
        expenses: true,
        settlementPayments: true,
      },
    });
    expect(clone.description).toBe("Public description");
    expect(clone.coverKey).toBeNull();
    expect(clone.sourcePublicPlanId).toBe(publication.id);
    expect(clone.sourceAuthorNameSnapshot).toBe("Original Author Snapshot");
    expect(clone.members).toHaveLength(1);
    expect(clone.members[0]).toMatchObject({ userId: cloner.id, role: TripRole.OWNER });
    expect(clone.places).toHaveLength(2);
    expect(clone.places.map((place) => place.addedBy)).toEqual([cloner.id, cloner.id]);
    expect(clone.places.map((place) => place.id)).not.toContain(privatePlace.id);
    expect(clone.expenses).toHaveLength(0);
    expect(clone.settlementPayments).toHaveLength(0);
    expect(await prisma.settlementPayment.findMany({ select: { id: true } })).toEqual([
      { id: sourcePayment.id },
    ]);
    expect(JSON.stringify(result)).not.toContain(sourcePayment.id);
    expect(JSON.stringify(result)).not.toContain("4321");
    expect(await prisma.comment.count({ where: { place: { tripId: clone.id } } })).toBe(0);

    const plan = decodePlanSnapshot(new Uint8Array(clone.yjsDocument!.docState));
    expect(plan.days.map((day) => day.date)).toEqual(["2027-12-30", "2027-12-31", "2028-01-01"]);
    expect(plan.days[0].items[0].startTime).toBe("08:30");
    expect(plan.days[2].items[0].startTime).toBe("19:05");
    expect(
      clone.itineraries.map((day) => ({
        id: day.id,
        dayIndex: day.dayIndex,
        date: day.date.toISOString().slice(0, 10),
        notes: day.notes,
        items: day.items.map((item) => ({
          id: item.id,
          placeId: item.placeId,
          order: item.order,
          startTime: item.startTime?.toISOString().slice(11, 16) ?? null,
          notes: item.notes,
        })),
      })),
    ).toEqual(plan.days);
    expect(JSON.stringify(plan)).not.toContain(sourceTrip.id);
    expect(JSON.stringify(plan)).not.toContain(privatePlace.id);
    expect(JSON.stringify(plan)).not.toContain(sourcePayment.id);
    expect(JSON.stringify(plan)).not.toContain("4321");
  });

  it("copies the published cover, not the source Trip's current cover (M9-F5)", async () => {
    const { sourceTrip, publication } = await sourceFixture();
    await prisma.publicPlan.update({
      where: { id: publication.id },
      data: { coverKey: "sunset-valley" },
    });
    await prisma.trip.update({ where: { id: sourceTrip.id }, data: { coverKey: "eiffel-tower" } });
    const cloner = await user("Cloner");
    authMock.mockResolvedValue({ user: { id: cloner.id } });

    const response = await cloneRequest(publication.id, { startDate: "2027-05-01" });
    expect(response.status).toBe(201);
    const result = await response.json();
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: result.id } })).coverKey).toBe(
      "sunset-valley",
    );
    expect(await getTripForUser(cloner.id, result.id)).toMatchObject({ coverKey: "sunset-valley" });
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: sourceTrip.id } })).coverKey).toBe(
      "eiffel-tower",
    );
  });

  it("copies published trip notes into the clone's Yjs document (M9-F7)", async () => {
    const { publication } = await sourceFixture();
    const stored = await prisma.publicPlan.findUniqueOrThrow({ where: { id: publication.id } });
    await prisma.publicPlan.update({
      where: { id: publication.id },
      data: {
        snapshot: { ...(stored.snapshot as Record<string, unknown>), notes: "Bring cash" },
      },
    });
    const cloner = await user("Cloner");
    authMock.mockResolvedValue({ user: { id: cloner.id } });

    const response = await cloneRequest(publication.id, { startDate: "2027-05-01" });
    expect(response.status).toBe(201);
    const { id } = await response.json();
    const document = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: id } });
    expect(decodePlanSnapshot(new Uint8Array(document.docState)).notes).toBe("Bring cash");
  });

  it("supports a leap-day start, custom name/currency, and current-status attribution", async () => {
    const { publication } = await sourceFixture();
    const cloner = await user("Cloner");
    const result = await clonePublicPlan(
      cloner.id,
      publication.id,
      clonePublicPlanSchema.parse({
        startDate: "2028-02-29",
        name: "  Custom clone  ",
        currency: " usd ",
      }),
    );
    expect(result).toMatchObject({
      name: "Custom clone",
      currency: "USD",
      startDate: "2028-02-29",
      endDate: "2028-03-02",
    });
    expect(await getTripForUser(cloner.id, result.id)).toMatchObject({
      attribution: {
        publicPlanId: publication.id,
        authorName: "Original Author Snapshot",
        publicLinkAvailable: true,
      },
    });
    await prisma.publicPlan.update({
      where: { id: publication.id },
      data: { status: PublicPlanStatus.UNPUBLISHED },
    });
    expect(await getTripForUser(cloner.id, result.id)).toMatchObject({
      attribution: {
        publicPlanId: publication.id,
        authorName: "Original Author Snapshot",
        publicLinkAvailable: false,
      },
    });
    expect(await prisma.trip.count({ where: { id: result.id } })).toBe(1);

    await prisma.publicPlan.update({
      where: { id: publication.id },
      data: {
        status: PublicPlanStatus.PUBLISHED,
        authorNameSnapshot: "Renamed source author",
      },
    });
    expect(await getTripForUser(cloner.id, result.id)).toMatchObject({
      attribution: {
        publicPlanId: publication.id,
        authorName: "Original Author Snapshot",
        publicLinkAvailable: true,
      },
    });
  });

  it("rejects disabled actors and rechecks the actor after a concurrent status lock", async () => {
    const { publication } = await sourceFixture();
    const disabled = await user("Disabled", UserStatus.BANNED);
    await expect(
      clonePublicPlan(
        disabled.id,
        publication.id,
        clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
      ),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });

    const racing = await user("Racing Cloner");
    const blocker = new Client({ connectionString: getAuthEnvironment().DATABASE_URL });
    await blocker.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT "id" FROM "User" WHERE "id" = $1 FOR UPDATE', [racing.id]);
      const pending = clonePublicPlan(
        racing.id,
        publication.id,
        clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      await blocker.query('UPDATE "User" SET "status" = \'BANNED\' WHERE "id" = $1', [racing.id]);
      await blocker.query("COMMIT");
      await expect(pending).rejects.toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });
    } finally {
      await blocker.query("ROLLBACK").catch(() => undefined);
      await blocker.end();
    }
    expect(await prisma.trip.count({ where: { sourcePublicPlanId: publication.id } })).toBe(0);
  });

  it("rechecks a source hidden while clone waits for its row lock", async () => {
    const { publication } = await sourceFixture();
    const cloner = await user("Cloner");
    const blocker = new Client({ connectionString: getAuthEnvironment().DATABASE_URL });
    await blocker.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT "id" FROM "PublicPlan" WHERE "id" = $1 FOR UPDATE', [
        publication.id,
      ]);
      const pending = clonePublicPlan(
        cloner.id,
        publication.id,
        clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      await blocker.query('UPDATE "PublicPlan" SET "status" = \'UNPUBLISHED\' WHERE "id" = $1', [
        publication.id,
      ]);
      await blocker.query("COMMIT");
      await expect(pending).rejects.toMatchObject({ code: "PUBLIC_PLAN_NOT_FOUND", status: 404 });
    } finally {
      await blocker.query("ROLLBACK").catch(() => undefined);
      await blocker.end();
    }
    expect(await prisma.trip.count({ where: { sourcePublicPlanId: publication.id } })).toBe(0);
  });

  it("serializes clone against source-author disable without a deadlock or raw error", async () => {
    const { author, publication } = await sourceFixture();
    const cloner = await user("Concurrent Cloner");
    const connectionString = getAuthEnvironment().DATABASE_URL;
    const blocker = new Client({ connectionString });
    const observer = new Client({ connectionString });
    await Promise.all([blocker.connect(), observer.connect()]);
    let blockerOpen = false;
    try {
      const blockerProcessId = (
        await blocker.query<{ processId: number }>('SELECT pg_backend_pid() AS "processId"')
      ).rows[0]!.processId;

      await blocker.query("BEGIN");
      blockerOpen = true;
      await blocker.query('SELECT "id" FROM "PublicPlan" WHERE "id" = $1 FOR UPDATE', [
        publication.id,
      ]);

      const clone = clonePublicPlan(
        cloner.id,
        publication.id,
        clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
      );
      await waitForBlockedSessions(observer, blockerProcessId, 1);

      const disableAuthor = banUser(author.id);
      await waitForBlockedSessions(observer, blockerProcessId, 2);

      await blocker.query("COMMIT");
      blockerOpen = false;
      const [cloneResult, disableResult] = await Promise.allSettled([clone, disableAuthor]);

      expect(disableResult.status).toBe("fulfilled");
      if (disableResult.status === "rejected") throw disableResult.reason;

      if (cloneResult.status === "rejected") {
        expect(cloneResult.reason).toMatchObject({ code: "PUBLIC_PLAN_NOT_FOUND", status: 404 });
      } else {
        expect(cloneResult.value.attribution.publicPlanId).toBe(publication.id);
      }

      expect(await prisma.user.findUniqueOrThrow({ where: { id: author.id } })).toMatchObject({
        status: UserStatus.BANNED,
      });
      expect(
        await prisma.publicPlan.findUniqueOrThrow({ where: { id: publication.id } }),
      ).toMatchObject({ status: PublicPlanStatus.UNPUBLISHED });
      expect(await prisma.trip.count({ where: { sourcePublicPlanId: publication.id } })).toBe(
        cloneResult.status === "fulfilled" ? 1 : 0,
      );
    } finally {
      if (blockerOpen) await blocker.query("ROLLBACK").catch(() => undefined);
      await Promise.all([blocker.end(), observer.end()]);
    }
  });

  it("rolls back the whole clone graph when final Yjs persistence fails", async () => {
    const { publication } = await sourceFixture();
    const cloner = await user("Cloner");
    const before = {
      trips: await prisma.trip.count(),
      members: await prisma.tripMember.count(),
      places: await prisma.place.count(),
      itineraries: await prisma.itinerary.count(),
      items: await prisma.itineraryItem.count(),
      documents: await prisma.yjsDocument.count(),
    };
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_m8_yjs() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'clone yjs failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_m8_yjs BEFORE INSERT ON "YjsDocument" FOR EACH ROW EXECUTE FUNCTION fail_m8_yjs()`,
    );
    try {
      await expect(
        clonePublicPlan(
          cloner.id,
          publication.id,
          clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
        ),
      ).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_m8_yjs ON "YjsDocument"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_m8_yjs()`);
    }
    expect({
      trips: await prisma.trip.count(),
      members: await prisma.tripMember.count(),
      places: await prisma.place.count(),
      itineraries: await prisma.itinerary.count(),
      items: await prisma.itineraryItem.count(),
      documents: await prisma.yjsDocument.count(),
    }).toEqual(before);
  });

  it("fails closed for a malformed persisted snapshot without leaving clone data", async () => {
    const { publication } = await sourceFixture();
    const cloner = await user("Cloner");
    await prisma.publicPlan.update({
      where: { id: publication.id },
      data: {
        snapshot: {
          ...publicSnapshot,
          days: [{ ...publicSnapshot.days[0], dayIndex: 2 }],
        },
      },
    });
    await expect(
      clonePublicPlan(
        cloner.id,
        publication.id,
        clonePublicPlanSchema.parse({ startDate: "2027-01-01" }),
      ),
    ).rejects.toThrow("Stored PublicPlan snapshot is invalid.");
    expect(await prisma.trip.count({ where: { sourcePublicPlanId: publication.id } })).toBe(0);
  });
});
