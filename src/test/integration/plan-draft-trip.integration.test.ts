import { Client } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// AI-01-B1 (plan 29 §6.2, §6.3): POST /api/v1/plan-drafts/trips builds a Trip from a draft
// snapshot through the same writer as PublicPlan clone. No AI or geocoding provider is involved.

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in plan-draft trip integration test.");
  }),
}));

import { POST as createTripFromDraftRoute } from "@/app/api/v1/plan-drafts/trips/route";
import { POST as createTripRoute } from "@/app/api/v1/trips/route";
import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import type { PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import { createTripFromDraftSchema } from "@/modules/community/domain/plan-draft";
import { TripRole, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { RATE_LIMITS, consumeRateLimit } from "@/shared/http/rate-limit";
import { createTripFromDraft } from "@/modules/community/server";
import { getTripForUser } from "@/modules/trips/server";

const draftSnapshot: PublicPlanSnapshotV1 = {
  schemaVersion: 1,
  notes: "Mang áo khoác.\n• Đặt xe trước.",
  places: [
    {
      key: "place_1",
      name: "Chợ Đà Lạt",
      address: "Nguyễn Thị Minh Khai, Đà Lạt",
      latitude: 11.9425,
      longitude: 108.4374,
      category: "market",
    },
    {
      key: "place_2",
      name: "Hồ Xuân Hương",
      address: null,
      latitude: 11.9404,
      longitude: 108.4422,
      category: null,
    },
    {
      key: "place_3",
      name: "Đồi chè Cầu Đất",
      address: "Xuân Trường, Đà Lạt",
      latitude: 11.8756,
      longitude: 108.5532,
      category: "nature",
    },
  ],
  days: [
    {
      dayIndex: 1,
      notes: "Trung tâm thành phố",
      items: [
        { placeKey: "place_1", order: 0, startTime: "08:30", notes: "Ăn sáng. Khoảng 60 phút." },
        { placeKey: "place_2", order: 1, startTime: null, notes: null },
      ],
    },
    // A day whose stops were all dropped by geocoding stays, with no items.
    { dayIndex: 2, notes: null, items: [] },
    {
      dayIndex: 3,
      notes: "Ngoại ô",
      items: [
        { placeKey: "place_3", order: 0, startTime: "06:45", notes: "Săn mây. Khoảng 120 phút." },
        { placeKey: "place_1", order: 1, startTime: "19:05", notes: "Quay lại chợ đêm." },
      ],
    },
  ],
};

function draftBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "3 ngày ở Đà Lạt",
    destination: "Đà Lạt",
    snapshot: draftSnapshot,
    startDate: "2027-12-30",
    currency: "VND",
    ...overrides,
  };
}

function jsonRequest(path: string, body: unknown, origin = getAuthEnvironment().APP_URL) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: new URL(origin).origin },
    body: JSON.stringify(body),
  });
}

function draftRequest(body: unknown, origin?: string) {
  return createTripFromDraftRoute(jsonRequest("/api/v1/plan-drafts/trips", body, origin));
}

async function clearTables() {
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
  await prisma.rateLimitBucket.deleteMany();
}

async function graphCounts() {
  return {
    trips: await prisma.trip.count(),
    members: await prisma.tripMember.count(),
    places: await prisma.place.count(),
    itineraries: await prisma.itinerary.count(),
    items: await prisma.itineraryItem.count(),
    documents: await prisma.yjsDocument.count(),
  };
}

async function user(name: string, status: UserStatus = UserStatus.ACTIVE) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase().replace(/\s+/g, "-")}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      status,
    },
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clearTables();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("AI-01 create a Trip from a plan draft", () => {
  it("creates the full graph and a Yjs plan that matches the snapshot, without attribution", async () => {
    const owner = await user("Draft Owner");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    const response = await draftRequest(draftBody());
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result).toMatchObject({
      name: "3 ngày ở Đà Lạt",
      description: null,
      destination: "Đà Lạt",
      startDate: "2027-12-30",
      // endDate = startDate + days − 1, across a year boundary.
      endDate: "2028-01-01",
      currency: "VND",
      planMode: "EDIT",
      coverKey: null,
      createdBy: owner.id,
      currentUserRole: "OWNER",
      attribution: null,
    });

    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: result.id },
      include: {
        members: true,
        places: true,
        itineraries: {
          orderBy: { dayIndex: "asc" },
          include: { items: { orderBy: { order: "asc" } } },
        },
        yjsDocument: true,
      },
    });
    expect(trip.sourcePublicPlanId).toBeNull();
    expect(trip.sourceAuthorId).toBeNull();
    expect(trip.sourceAuthorNameSnapshot).toBeNull();
    expect(trip.coverKey).toBeNull();
    expect(trip.members).toEqual([
      expect.objectContaining({ userId: owner.id, role: TripRole.OWNER }),
    ]);
    expect(
      trip.places
        .map(({ name, address, latitude, longitude, category, addedBy }) => ({
          name,
          address,
          latitude,
          longitude,
          category,
          addedBy,
        }))
        .sort((left, right) => left.name.localeCompare(right.name)),
    ).toEqual(
      draftSnapshot.places
        .map(({ name, address, latitude, longitude, category }) => ({
          name,
          address,
          latitude,
          longitude,
          category,
          addedBy: owner.id,
        }))
        .sort((left, right) => left.name.localeCompare(right.name)),
    );

    const keyByPlaceId = new Map(
      trip.places.map((place) => [
        place.id,
        draftSnapshot.places.find((candidate) => candidate.name === place.name)!.key,
      ]),
    );
    const plan = decodePlanSnapshot(new Uint8Array(trip.yjsDocument!.docState));
    expect(plan.notes).toBe(draftSnapshot.notes);
    expect(
      plan.days.map((day) => ({
        dayIndex: day.dayIndex,
        date: day.date,
        notes: day.notes,
        items: day.items.map((item) => ({
          placeKey: keyByPlaceId.get(item.placeId),
          order: item.order,
          startTime: item.startTime,
          notes: item.notes,
        })),
      })),
    ).toEqual(
      draftSnapshot.days.map((day, position) => ({
        ...day,
        date: ["2027-12-30", "2027-12-31", "2028-01-01"][position],
      })),
    );
    expect(plan.days[1].items).toEqual([]);

    // The relational read model and the Yjs document describe the same plan.
    expect(
      trip.itineraries.map((day) => ({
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

    // It opens like any other Trip of the owner.
    expect(await getTripForUser(owner.id, result.id)).toMatchObject({
      id: result.id,
      currentUserRole: TripRole.OWNER,
      attribution: null,
    });
  });

  it("answers with the same body shape as POST /api/v1/trips", async () => {
    const owner = await user("Shape Owner");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    const manual = await createTripRoute(
      jsonRequest("/api/v1/trips", {
        name: "Manual",
        destination: "Đà Lạt",
        startDate: "2027-01-01",
        endDate: "2027-01-03",
      }),
    );
    const draft = await draftRequest(draftBody());
    expect([manual.status, draft.status]).toEqual([201, 201]);
    const [manualBody, draftResult] = await Promise.all([manual.json(), draft.json()]);
    expect(Object.keys(draftResult).sort()).toEqual(Object.keys(manualBody).sort());
    expect(draftResult.attribution).toBe(manualBody.attribution);
    expect(draftResult.currentUserRole).toBe(manualBody.currentUserRole);
  });

  it("accepts a 7-day packed draft larger than the default 16 KiB body limit", async () => {
    const owner = await user("Large Draft Owner");
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const places = Array.from({ length: 42 }, (_, index) => ({
      key: `place_${index + 1}`,
      name: `Điểm tham quan số ${index + 1} ở Đà Lạt`,
      address: `Đường Trần Hưng Đạo số ${index + 1}, Phường Xuân Hương, Thành phố Đà Lạt, Lâm Đồng, Việt Nam`,
      latitude: 11.94 + index / 1000,
      longitude: 108.43 + index / 1000,
      category: "viewpoint",
    }));
    const snapshot: PublicPlanSnapshotV1 = {
      schemaVersion: 1,
      notes: "Mang áo khoác, đặt phòng trước. ".repeat(20).trim(),
      places,
      days: Array.from({ length: 7 }, (_, day) => ({
        dayIndex: day + 1,
        notes: `Ngày ${day + 1}: khám phá trung tâm và vùng ven`,
        items: Array.from({ length: 6 }, (_, order) => ({
          placeKey: `place_${day * 6 + order + 1}`,
          order,
          startTime: `${String(7 + order * 2).padStart(2, "0")}:00`,
          notes: "Hợp với sở thích thiên nhiên và cà phê, nên đến sớm để tránh đông. "
            .repeat(3)
            .trim(),
        })),
      })),
    };
    const body = draftBody({ title: "7 ngày ở Đà Lạt", snapshot });
    expect(new TextEncoder().encode(JSON.stringify(body)).byteLength).toBeGreaterThan(16 * 1024);

    const response = await draftRequest(body);
    expect(response.status).toBe(201);
    expect(await graphCounts()).toMatchObject({ places: 42, itineraries: 7, items: 42 });
  });

  it("uses the custom name and currency when given and keeps the title otherwise", async () => {
    const owner = await user("Named Owner");
    const result = await createTripFromDraft(
      owner.id,
      createTripFromDraftSchema.parse(
        draftBody({ name: "  Đà Lạt với nhóm  ", currency: " usd ", startDate: "2028-02-28" }),
      ),
    );
    expect(result).toMatchObject({
      name: "Đà Lạt với nhóm",
      currency: "USD",
      startDate: "2028-02-28",
      endDate: "2028-03-01",
    });

    const oneDay = await createTripFromDraft(
      owner.id,
      createTripFromDraftSchema.parse(
        draftBody({
          snapshot: {
            schemaVersion: 1,
            places: [draftSnapshot.places[0]],
            days: [{ dayIndex: 1, notes: null, items: [draftSnapshot.days[0].items[0]] }],
          },
          startDate: "2027-06-01",
        }),
      ),
    );
    expect(oneDay).toMatchObject({
      name: "3 ngày ở Đà Lạt",
      startDate: "2027-06-01",
      endDate: "2027-06-01",
    });
    const document = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: oneDay.id } });
    expect(decodePlanSnapshot(new Uint8Array(document.docState)).notes).toBeUndefined();
  });

  it("rejects an invalid snapshot with 400 VALIDATION_ERROR and writes nothing", async () => {
    const owner = await user("Validating Owner");
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const before = await graphCounts();

    const [firstDay, secondDay, thirdDay] = draftSnapshot.days;
    const eightDays = Array.from({ length: 8 }, (_, position) => ({
      dayIndex: position + 1,
      notes: null,
      items: [{ placeKey: "place_1", order: 0, startTime: null, notes: null }],
    }));
    const invalidSnapshots = {
      unknownPlaceKey: {
        ...draftSnapshot,
        days: [
          {
            ...firstDay,
            items: [{ placeKey: "place_9", order: 0, startTime: null, notes: null }],
          },
          secondDay,
          thirdDay,
        ],
      },
      badOrder: {
        ...draftSnapshot,
        days: [firstDay, secondDay, { ...thirdDay, items: [...thirdDay.items].reverse() }],
      },
      eightDays: { ...draftSnapshot, days: eightDays },
      badDayIndex: { ...draftSnapshot, days: [firstDay, thirdDay] },
    };
    for (const [label, snapshot] of Object.entries(invalidSnapshots)) {
      const response = await draftRequest(draftBody({ snapshot }));
      expect(response.status, label).toBe(400);
      expect(await response.json(), label).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }

    for (const body of [
      draftBody({ startDate: "2027-02-29" }),
      draftBody({ title: " " }),
      draftBody({ currency: "ZZZ" }),
      draftBody({ coverKey: "eiffel-tower" }),
      { ...draftBody(), title: undefined },
    ]) {
      const response = await draftRequest(body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
    expect(await graphCounts()).toEqual(before);
  });

  it("returns 401 anonymously, 403 for a disabled account and 403 for a foreign origin", async () => {
    const before = await graphCounts();

    authMock.mockResolvedValue(null);
    const anonymous = await draftRequest(draftBody());
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: "AUTH_REQUIRED" } });

    const disabled = await user("Disabled Owner", UserStatus.BANNED);
    authMock.mockResolvedValue({ user: { id: disabled.id } });
    const disabledResponse = await draftRequest(draftBody());
    expect(disabledResponse.status).toBe(403);
    expect(await disabledResponse.json()).toMatchObject({ error: { code: "ACCOUNT_DISABLED" } });
    await expect(
      createTripFromDraft(disabled.id, createTripFromDraftSchema.parse(draftBody())),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });
    await expect(
      createTripFromDraft("missing-user", createTripFromDraftSchema.parse(draftBody())),
    ).rejects.toMatchObject({ code: "AUTH_REQUIRED", status: 401 });

    const active = await user("Active Owner");
    authMock.mockResolvedValue({ user: { id: active.id } });
    const crossOrigin = await draftRequest(draftBody(), "https://evil.example");
    expect(crossOrigin.status).toBe(403);
    expect(await crossOrigin.json()).toMatchObject({ error: { code: "INVALID_ORIGIN" } });

    expect(await graphCounts()).toEqual(before);
  });

  it("rechecks the actor after waiting for a concurrent status lock", async () => {
    const racing = await user("Racing Owner");
    const before = await graphCounts();
    const blocker = new Client({ connectionString: getAuthEnvironment().DATABASE_URL });
    await blocker.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query('SELECT "id" FROM "User" WHERE "id" = $1 FOR UPDATE', [racing.id]);
      const pending = createTripFromDraft(
        racing.id,
        createTripFromDraftSchema.parse(draftBody()),
      ).then(
        () => ({ ok: true as const }),
        (error: unknown) => ({ ok: false as const, error }),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      await blocker.query('UPDATE "User" SET "status" = \'BANNED\' WHERE "id" = $1', [racing.id]);
      await blocker.query("COMMIT");
      const outcome = await pending;
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error).toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });
      }
    } finally {
      await blocker.query("ROLLBACK").catch(() => undefined);
      await blocker.end();
    }
    expect(await graphCounts()).toEqual(before);
  });

  it("rolls back the whole graph when final Yjs persistence fails", async () => {
    const owner = await user("Rollback Owner");
    const before = await graphCounts();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_ai01_yjs() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'draft yjs failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_ai01_yjs BEFORE INSERT ON "YjsDocument" FOR EACH ROW EXECUTE FUNCTION fail_ai01_yjs()`,
    );
    try {
      await expect(
        createTripFromDraft(owner.id, createTripFromDraftSchema.parse(draftBody())),
      ).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_ai01_yjs ON "YjsDocument"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_ai01_yjs()`);
    }
    expect(await graphCounts()).toEqual(before);
  });

  it("limits Trip creation per user with 429 and Retry-After", async () => {
    // The integration config disables limits for other suites; this one exercises the route's.
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const owner = await user("Limited Owner");
    const other = await user("Other Owner");
    for (let count = 0; count < RATE_LIMITS.planDraftCreate.limit; count += 1) {
      await consumeRateLimit(RATE_LIMITS.planDraftCreate, owner.id);
    }
    const before = await graphCounts();

    authMock.mockResolvedValue({ user: { id: owner.id } });
    const limited = await draftRequest(draftBody());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await limited.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(await graphCounts()).toEqual(before);

    authMock.mockResolvedValue({ user: { id: other.id } });
    expect((await draftRequest(draftBody())).status).toBe(201);
  });
});
