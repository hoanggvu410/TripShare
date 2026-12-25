import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/identity/server/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in engagement seed integration test.");
  }),
}));

import { PublicPlanStatus, TripRole } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import {
  listPublicPlanComments,
  listPublicPlans,
  setPublicPlanLike,
} from "@/modules/community/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

import {
  engagementFor,
  removeSeededEngagement,
  SEED_USER_PREFIX,
  seedEngagement,
} from "../../../scripts/seed-engagement.mjs";

const client = new pg.Client({ connectionString: getAuthEnvironment().DATABASE_URL });
const snapshot = {
  schemaVersion: 1 as const,
  places: [],
  days: [{ dayIndex: 1, notes: null, items: [] }],
};

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

async function author(email: string) {
  return prisma.user.create({
    data: { name: "Author", email, emailVerified: new Date() },
  });
}

async function plan(authorId: string, id: string, status: PublicPlanStatus = "PUBLISHED") {
  const trip = await prisma.trip.create({
    data: {
      name: "Source",
      destination: "Da Nang",
      startDate: new Date("2026-06-10T00:00:00.000Z"),
      endDate: new Date("2026-06-10T00:00:00.000Z"),
      createdBy: authorId,
      members: { create: [{ userId: authorId, role: TripRole.OWNER }] },
      yjsDocument: {
        create: { docState: Buffer.from(encodePlanDocument({ schemaVersion: 1, days: [] })) },
      },
    },
  });
  return prisma.publicPlan.create({
    data: {
      id,
      sourceTripId: trip.id,
      authorId,
      authorNameSnapshot: "Author",
      title: `Plan ${id}`,
      destination: "Da Nang",
      durationDays: 1,
      status,
      snapshot,
      publishedAt: new Date("2026-10-20T00:00:00.000Z"),
    },
  });
}

const stored = (id: string) =>
  prisma.publicPlan.findUniqueOrThrow({
    where: { id },
    select: { likeCount: true, viewCount: true },
  });

beforeAll(async () => {
  await client.connect();
});

beforeEach(clearTables);

afterAll(async () => {
  await clearTables();
  await client.end();
  await prisma.$disconnect();
});

describe("engagement seed", () => {
  it("is deterministic per plan and within the intended ranges", () => {
    expect(engagementFor("plan-a")).toEqual(engagementFor("plan-a"));
    for (const id of ["plan-a", "plan-b", "plan-c", "sample-hue-public"]) {
      const { likes, views, comments } = engagementFor(id);
      expect(likes).toBeGreaterThanOrEqual(6);
      expect(likes).toBeLessThanOrEqual(30);
      expect(comments).toBeGreaterThanOrEqual(2);
      expect(comments).toBeLessThanOrEqual(5);
      expect(views).toBeGreaterThan(likes);
    }
  });

  it("writes nothing on a dry run", async () => {
    const owner = await author("owner@example.com");
    await plan(owner.id, "plan-dry");

    const summary = await seedEngagement(client, { dryRun: true });

    expect(summary).toEqual([expect.objectContaining({ id: "plan-dry", skipped: false })]);
    expect(await prisma.publicPlanLike.count()).toBe(0);
    expect(await prisma.publicPlanComment.count()).toBe(0);
    expect(await prisma.user.count({ where: { id: { startsWith: SEED_USER_PREFIX } } })).toBe(0);
    expect(await stored("plan-dry")).toEqual({ likeCount: 0, viewCount: 0 });
  });

  it("seeds real rows whose counts match the counters, only for PUBLISHED plans", async () => {
    const owner = await author("owner@example.com");
    await plan(owner.id, "plan-one");
    await plan(owner.id, "plan-two");
    await plan(owner.id, "plan-hidden", "UNPUBLISHED");

    await seedEngagement(client);

    for (const id of ["plan-one", "plan-two"]) {
      const expected = engagementFor(id);
      const row = await stored(id);
      expect(row.likeCount).toBe(expected.likes);
      expect(row.likeCount).toBe(
        await prisma.publicPlanLike.count({ where: { publicPlanId: id } }),
      );
      expect(row.viewCount).toBe(expected.views);
      expect(await prisma.publicPlanComment.count({ where: { publicPlanId: id } })).toBe(
        expected.comments,
      );
    }
    expect(await stored("plan-hidden")).toEqual({ likeCount: 0, viewCount: 0 });
    expect(await prisma.publicPlanLike.count({ where: { publicPlanId: "plan-hidden" } })).toBe(0);

    // What visitors see: the same numbers through the app's own read path.
    const page = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    const one = page.items.find((item) => item.id === "plan-one")!;
    expect(one.engagement).toMatchObject({
      likeCount: engagementFor("plan-one").likes,
      viewCount: engagementFor("plan-one").views,
      commentCount: engagementFor("plan-one").comments,
    });
    const comments = await listPublicPlanComments("plan-one", { limit: 20 }, null);
    expect(comments.items).toHaveLength(engagementFor("plan-one").comments);
    for (const item of comments.items) {
      expect(item.content.length).toBeGreaterThan(10);
      expect(new Date(item.createdAt).getTime()).toBeLessThanOrEqual(Date.now());
    }
  });

  it("creates travelers that cannot sign in", async () => {
    const owner = await author("owner@example.com");
    await plan(owner.id, "plan-one");

    await seedEngagement(client);

    const travelers = await prisma.user.findMany({
      where: { id: { startsWith: SEED_USER_PREFIX } },
    });
    expect(travelers.length).toBeGreaterThan(0);
    for (const traveler of travelers) {
      expect(traveler.passwordHash).toBeNull();
      expect(traveler.email.endsWith("@tripshare.invalid")).toBe(true);
      expect(traveler.status).toBe("ACTIVE");
    }
  });

  it("is idempotent: a second run skips seeded plans and changes nothing", async () => {
    const owner = await author("owner@example.com");
    await plan(owner.id, "plan-one");
    await seedEngagement(client);
    const before = await stored("plan-one");
    const likeRows = await prisma.publicPlanLike.count();
    const commentRows = await prisma.publicPlanComment.count();

    const second = await seedEngagement(client);

    expect(second).toEqual([{ id: "plan-one", skipped: true }]);
    expect(await stored("plan-one")).toEqual(before);
    expect(await prisma.publicPlanLike.count()).toBe(likeRows);
    expect(await prisma.publicPlanComment.count()).toBe(commentRows);
  });

  it("only seeds the plans of one author when asked", async () => {
    const mine = await author("mine@example.com");
    const other = await author("other@example.com");
    await plan(mine.id, "plan-mine");
    await plan(other.id, "plan-other");

    await seedEngagement(client, { authorEmail: "mine@example.com" });

    expect((await stored("plan-mine")).viewCount).toBeGreaterThan(0);
    expect(await stored("plan-other")).toEqual({ likeCount: 0, viewCount: 0 });
  });

  it("keeps counting from the seeded numbers: a real like adds one, an unlike takes it back", async () => {
    const owner = await author("owner@example.com");
    const visitor = await author("visitor@example.com");
    await plan(owner.id, "plan-one");
    await seedEngagement(client);
    const base = engagementFor("plan-one").likes;

    expect(await setPublicPlanLike(visitor.id, "plan-one", true)).toEqual({
      liked: true,
      likeCount: base + 1,
    });
    expect(await setPublicPlanLike(visitor.id, "plan-one", false)).toEqual({
      liked: false,
      likeCount: base,
    });
    expect((await stored("plan-one")).likeCount).toBe(base);
  });

  it("removes the seeded likes and comments but keeps real ones", async () => {
    const owner = await author("owner@example.com");
    const visitor = await author("visitor@example.com");
    await plan(owner.id, "plan-one");
    await seedEngagement(client);
    await setPublicPlanLike(visitor.id, "plan-one", true);
    await prisma.publicPlanComment.create({
      data: { publicPlanId: "plan-one", authorId: visitor.id, content: "A real comment" },
    });

    const result = await removeSeededEngagement(client);

    expect(result).toEqual({ plans: 1 });
    expect(
      await prisma.publicPlanLike.count({ where: { userId: { startsWith: SEED_USER_PREFIX } } }),
    ).toBe(0);
    expect(
      await prisma.publicPlanComment.count({
        where: { authorId: { startsWith: SEED_USER_PREFIX } },
      }),
    ).toBe(0);
    expect((await stored("plan-one")).likeCount).toBe(1);
    expect(await prisma.publicPlanComment.count()).toBe(1);
  });
});
