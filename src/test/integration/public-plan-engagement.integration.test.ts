import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in engagement integration test.");
  }),
}));

import { GET as getPublicPlanRoute } from "@/app/api/v1/public-plans/[publicPlanId]/route";
import {
  DELETE as unlikeRoute,
  PUT as likeRoute,
} from "@/app/api/v1/public-plans/[publicPlanId]/like/route";
import { POST as viewRoute } from "@/app/api/v1/public-plans/[publicPlanId]/views/route";
import { GET as listPublicPlansRoute } from "@/app/api/v1/public-plans/route";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { banUser, softDeleteUser } from "@/modules/identity/server";
import {
  getPublicPlan,
  listPublicPlans,
  publishPlan,
  recordPublicPlanView,
  setPublicPlanLike,
  unpublishPlan,
} from "@/modules/community/server";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { RATE_LIMITS } from "@/shared/http/rate-limit";

const snapshot = {
  schemaVersion: 1 as const,
  places: [],
  days: [{ dayIndex: 1, notes: null, items: [] }],
};
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36";
const origin = new URL(getAuthEnvironment().APP_URL).origin;

// The real republish path (upsert on the same row). The plan fixture's Yjs document is empty,
// so give the Trip a one-day document first; the provider sync is stubbed out.
async function republish(userId: string, tripId: string) {
  await prisma.yjsDocument.update({
    where: { tripId },
    data: {
      docState: Buffer.from(
        encodePlanDocument({
          schemaVersion: 1,
          days: [{ id: "day-1", dayIndex: 1, date: "2026-06-10", notes: null, items: [] }],
        }),
      ),
    },
  });
  await publishPlan(
    userId,
    tripId,
    { title: "A plan", description: null, destination: "Da Nang", showSpend: true },
    { sync: async (id) => ({ tripId: id, dayCount: 1 }) },
  );
}

async function clearTables() {
  await prisma.rateLimitBucket.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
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

async function plan(
  author: { id: string },
  options: { id?: string; status?: PublicPlanStatus; likeCount?: number; publishedAt?: Date } = {},
) {
  const trip = await prisma.trip.create({
    data: {
      name: "Source",
      destination: "Da Nang",
      startDate: new Date("2026-06-10T00:00:00.000Z"),
      endDate: new Date("2026-06-10T00:00:00.000Z"),
      createdBy: author.id,
      members: { create: [{ userId: author.id, role: TripRole.OWNER }] },
      yjsDocument: {
        create: { docState: Buffer.from(encodePlanDocument({ schemaVersion: 1, days: [] })) },
      },
    },
  });
  return prisma.publicPlan.create({
    data: {
      id: options.id,
      sourceTripId: trip.id,
      authorId: author.id,
      authorNameSnapshot: "Author",
      title: "A plan",
      destination: "Da Nang",
      durationDays: 1,
      status: options.status ?? PublicPlanStatus.PUBLISHED,
      snapshot,
      likeCount: options.likeCount ?? 0,
      publishedAt: options.publishedAt ?? new Date("2026-10-09T00:00:00.000Z"),
    },
  });
}

function signedInAs(userId: string | null) {
  authMock.mockResolvedValue(userId ? { user: { id: userId } } : null);
}

function mutation(
  method: string,
  path: string,
  headers: Record<string, string> = {},
  withOrigin = true,
) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { ...(withOrigin ? { origin } : {}), ...headers },
  });
}

const ctx = (publicPlanId: string) => ({ params: Promise.resolve({ publicPlanId }) });
const putLike = (id: string, withOrigin = true) =>
  likeRoute(mutation("PUT", `/api/v1/public-plans/${id}/like`, {}, withOrigin), ctx(id));
const deleteLike = (id: string) =>
  unlikeRoute(mutation("DELETE", `/api/v1/public-plans/${id}/like`), ctx(id));
const postView = (id: string, headers: Record<string, string> = {}) =>
  viewRoute(mutation("POST", `/api/v1/public-plans/${id}/views`, headers), ctx(id));

async function counters(publicPlanId: string) {
  return prisma.publicPlan.findUniqueOrThrow({
    where: { id: publicPlanId },
    select: { likeCount: true, viewCount: true, updatedAt: true },
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clearTables();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("WB-B1 like route", () => {
  it("requires an ACTIVE signed-in user and the same origin", async () => {
    const author = await user("Author");
    const target = await plan(author);

    signedInAs(null);
    expect((await putLike(target.id)).status).toBe(401);

    const viewer = await user("Viewer");
    signedInAs(viewer.id);
    const badOrigin = await putLike(target.id, false);
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).error.code).toBe("INVALID_ORIGIN");

    for (const status of [UserStatus.DELETED, UserStatus.BANNED]) {
      const disabled = await user(`Disabled${status}`, status);
      signedInAs(disabled.id);
      const response = await putLike(target.id);
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    }
    expect((await counters(target.id)).likeCount).toBe(0);
  });

  it("returns PUBLIC_PLAN_NOT_FOUND for missing and unpublished plans", async () => {
    const author = await user("Author");
    const hidden = await plan(author, { status: PublicPlanStatus.UNPUBLISHED });
    const viewer = await user("Viewer");
    signedInAs(viewer.id);

    for (const id of [hidden.id, "missing-plan"]) {
      for (const call of [putLike, deleteLike]) {
        const response = await call(id);
        expect(response.status).toBe(404);
        expect((await response.json()).error.code).toBe("PUBLIC_PLAN_NOT_FOUND");
      }
    }
  });

  it("likes and unlikes idempotently and lets the author like their own plan", async () => {
    const author = await user("Author");
    const viewer = await user("Viewer");
    const target = await plan(author);

    signedInAs(viewer.id);
    expect(await (await putLike(target.id)).json()).toEqual({ liked: true, likeCount: 1 });
    expect(await (await putLike(target.id)).json()).toEqual({ liked: true, likeCount: 1 });
    expect(await prisma.publicPlanLike.count({ where: { publicPlanId: target.id } })).toBe(1);

    signedInAs(author.id);
    expect(await (await putLike(target.id)).json()).toEqual({ liked: true, likeCount: 2 });

    signedInAs(viewer.id);
    expect(await (await deleteLike(target.id)).json()).toEqual({ liked: false, likeCount: 1 });
    expect(await (await deleteLike(target.id)).json()).toEqual({ liked: false, likeCount: 1 });
    expect((await counters(target.id)).likeCount).toBe(1);
  });

  it("keeps likeCount equal to the number of rows under concurrency", async () => {
    const author = await user("Author");
    const target = await plan(author);
    const fans = await Promise.all(Array.from({ length: 20 }, (_, index) => user(`Fan${index}`)));

    await Promise.all(fans.map((fan) => setPublicPlanLike(fan.id, target.id, true)));
    expect((await counters(target.id)).likeCount).toBe(20);
    expect(await prisma.publicPlanLike.count({ where: { publicPlanId: target.id } })).toBe(20);

    // Ten users unlike while ten others (some already liked) like again.
    await Promise.all([
      ...fans.slice(0, 10).map((fan) => setPublicPlanLike(fan.id, target.id, false)),
      ...fans.slice(0, 10).map((fan) => setPublicPlanLike(fan.id, target.id, true)),
      ...fans.slice(10).map((fan) => setPublicPlanLike(fan.id, target.id, true)),
    ]);
    const rows = await prisma.publicPlanLike.count({ where: { publicPlanId: target.id } });
    expect((await counters(target.id)).likeCount).toBe(rows);
  });

  it("does not touch updatedAt for likes, unlikes or views", async () => {
    const author = await user("Author");
    const viewer = await user("Viewer");
    const target = await plan(author);
    const before = (await counters(target.id)).updatedAt;

    await setPublicPlanLike(viewer.id, target.id, true);
    await setPublicPlanLike(viewer.id, target.id, false);
    await recordPublicPlanView({
      publicPlanId: target.id,
      viewerUserId: viewer.id,
      ip: "203.0.113.1",
      userAgent: BROWSER_UA,
    });
    expect((await counters(target.id)).updatedAt).toEqual(before);
  });

  it("keeps likes of DELETED and BANNED accounts, and across unpublish and republish", async () => {
    const author = await user("Author");
    const deleted = await user("Leaver");
    const banned = await user("Banned");
    const target = await plan(author);
    await setPublicPlanLike(deleted.id, target.id, true);
    await setPublicPlanLike(banned.id, target.id, true);

    await softDeleteUser(deleted.id);
    await banUser(banned.id);
    expect((await counters(target.id)).likeCount).toBe(2);
    expect(await prisma.publicPlanLike.count({ where: { publicPlanId: target.id } })).toBe(2);

    // Same stable row after unpublish / publish keeps every counter (B-D4).
    const trip = await prisma.trip.findFirstOrThrow({ where: { createdBy: author.id } });
    await prisma.publicPlan.update({ where: { id: target.id }, data: { viewCount: 5 } });
    await unpublishPlan(author.id, trip.id);
    signedInAs(author.id);
    expect((await putLike(target.id)).status).toBe(404);
    await republish(author.id, trip.id);
    expect(await counters(target.id)).toMatchObject({ likeCount: 2, viewCount: 5 });
    expect((await prisma.publicPlan.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      PublicPlanStatus.PUBLISHED,
    );
  });
});

describe("WB-B1 views", () => {
  const input = (
    publicPlanId: string,
    overrides: Partial<Parameters<typeof recordPublicPlanView>[0]> = {},
  ) => ({
    publicPlanId,
    viewerUserId: null,
    ip: "203.0.113.1",
    userAgent: BROWSER_UA,
    ...overrides,
  });

  it("counts one view per viewer, plan and UTC day", async () => {
    const author = await user("Author");
    const viewer = await user("Viewer");
    const target = await plan(author);
    const day1 = new Date("2026-11-03T10:00:00.000Z");
    const day2 = new Date("2026-11-04T01:00:00.000Z");

    expect(
      await recordPublicPlanView(input(target.id, { viewerUserId: viewer.id, now: day1 })),
    ).toEqual({ counted: true });
    expect(
      await recordPublicPlanView(input(target.id, { viewerUserId: viewer.id, now: day1 })),
    ).toEqual({ counted: false });
    expect((await counters(target.id)).viewCount).toBe(1);

    expect(
      await recordPublicPlanView(input(target.id, { viewerUserId: viewer.id, now: day2 })),
    ).toEqual({ counted: true });
    expect((await counters(target.id)).viewCount).toBe(2);
  });

  it("ignores the author, bots and empty user agents", async () => {
    const author = await user("Author");
    const target = await plan(author);

    expect(await recordPublicPlanView(input(target.id, { viewerUserId: author.id }))).toEqual({
      counted: false,
    });
    for (const userAgent of ["Googlebot/2.1", "curl/8.4.0", "", null]) {
      expect(await recordPublicPlanView(input(target.id, { userAgent }))).toEqual({
        counted: false,
      });
    }
    expect((await counters(target.id)).viewCount).toBe(0);
    expect(await prisma.publicPlanView.count()).toBe(0);
  });

  it("tells guests apart by IP and user agent", async () => {
    const author = await user("Author");
    const target = await plan(author);

    await recordPublicPlanView(input(target.id));
    await recordPublicPlanView(input(target.id));
    await recordPublicPlanView(input(target.id, { ip: "203.0.113.2" }));
    await recordPublicPlanView(input(target.id, { userAgent: `${BROWSER_UA} Other` }));
    expect((await counters(target.id)).viewCount).toBe(3);
    const keys = await prisma.publicPlanView.findMany({ select: { viewerKey: true } });
    expect(keys).toHaveLength(3);
    expect(keys.every((row) => /^[0-9a-f]{32}$/.test(row.viewerKey))).toBe(true);
  });

  it("answers 204 without a body whatever happened, including unknown plans", async () => {
    const author = await user("Author");
    const hidden = await plan(author, { status: PublicPlanStatus.UNPUBLISHED });
    const visible = await plan(author);
    signedInAs(null);

    for (const id of [visible.id, hidden.id, "missing-plan"]) {
      const response = await postView(id, { "user-agent": BROWSER_UA });
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    const bot = await postView(visible.id, { "user-agent": "Googlebot/2.1" });
    expect(bot.status).toBe(204);
    expect((await counters(visible.id)).viewCount).toBe(1);
    expect((await counters(hidden.id)).viewCount).toBe(0);
  });

  it("returns 403 for a cross-origin view call", async () => {
    const author = await user("Author");
    const target = await plan(author);
    signedInAs(null);
    const response = await viewRoute(
      mutation(
        "POST",
        `/api/v1/public-plans/${target.id}/views`,
        { "user-agent": BROWSER_UA },
        false,
      ),
      ctx(target.id),
    );
    expect(response.status).toBe(403);
  });

  it("answers 204 and does not count when the view rate limit is exceeded", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const author = await user("Author");
    const target = await plan(author);
    signedInAs(null);

    for (let call = 0; call < RATE_LIMITS.publicPlanView.limit + 3; call += 1) {
      const response = await postView(target.id, {
        "user-agent": `${BROWSER_UA} #${call}`,
        "x-forwarded-for": "198.51.100.9",
      });
      expect(response.status).toBe(204);
    }
    expect((await counters(target.id)).viewCount).toBe(RATE_LIMITS.publicPlanView.limit);
  });

  it("prunes dedupe rows older than yesterday on a lucky call", async () => {
    const author = await user("Author");
    const target = await plan(author);
    const now = new Date("2026-11-10T10:00:00.000Z");
    await prisma.publicPlanView.createMany({
      data: [
        { publicPlanId: target.id, viewerKey: "a".repeat(32), day: new Date("2026-11-07") },
        { publicPlanId: target.id, viewerKey: "b".repeat(32), day: new Date("2026-11-09") },
      ],
    });
    vi.spyOn(Math, "random").mockReturnValue(0);
    await recordPublicPlanView(input(target.id, { now }));

    const days = (await prisma.publicPlanView.findMany({ select: { day: true } })).map((row) =>
      row.day.toISOString().slice(0, 10),
    );
    expect(days.sort()).toEqual(["2026-11-09", "2026-11-10"]);
  });
});

describe("WB-B1 list and detail reads", () => {
  it("returns engagement counts, ignoring deleted and banned-author comments", async () => {
    const author = await user("Author");
    const commenter = await user("Commenter");
    const banned = await user("Banned");
    const leaver = await user("Leaver", UserStatus.DELETED);
    const cloner = await user("Cloner");
    const busy = await plan(author, { id: "plan-busy", likeCount: 4 });
    const quiet = await plan(author, {
      id: "plan-quiet",
      publishedAt: new Date("2026-10-08T00:00:00.000Z"),
    });
    await prisma.publicPlan.update({ where: { id: busy.id }, data: { viewCount: 9 } });

    await prisma.publicPlanComment.createMany({
      data: [
        { publicPlanId: busy.id, authorId: commenter.id, content: "visible" },
        { publicPlanId: busy.id, authorId: leaver.id, content: "from a deleted account" },
        { publicPlanId: busy.id, authorId: banned.id, content: "banned later" },
        { publicPlanId: busy.id, authorId: commenter.id, content: "gone", deletedAt: new Date() },
      ],
    });
    await prisma.user.update({ where: { id: banned.id }, data: { status: UserStatus.BANNED } });
    const sourceTrip = await prisma.trip.findFirstOrThrow({ where: { createdBy: author.id } });
    await prisma.trip.create({
      data: {
        name: "Clone",
        destination: "Da Nang",
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        endDate: new Date("2026-12-01T00:00:00.000Z"),
        createdBy: cloner.id,
        sourcePublicPlanId: busy.id,
        sourceAuthorId: author.id,
        sourceAuthorNameSnapshot: "Author",
      },
    });
    expect(sourceTrip.id).toBeTruthy();

    const page = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    const byId = new Map(page.items.map((item) => [item.id, item.engagement]));
    expect(byId.get("plan-busy")).toEqual({
      likeCount: 4,
      viewCount: 9,
      commentCount: 2,
      cloneCount: 1,
    });
    expect(byId.get("plan-quiet")).toEqual({
      likeCount: 0,
      viewCount: 0,
      commentCount: 0,
      cloneCount: 0,
    });
    expect((await getPublicPlan(quiet.id)).engagement.commentCount).toBe(0);
  });

  it("reports likedByMe as null, false or true on the detail route", async () => {
    const author = await user("Author");
    const viewer = await user("Viewer");
    const target = await plan(author);

    signedInAs(null);
    const guest = await getPublicPlanRoute(new Request("http://localhost"), ctx(target.id));
    expect((await guest.json()).likedByMe).toBeNull();

    signedInAs(viewer.id);
    const before = await getPublicPlanRoute(new Request("http://localhost"), ctx(target.id));
    expect((await before.json()).likedByMe).toBe(false);

    await setPublicPlanLike(viewer.id, target.id, true);
    const after = await getPublicPlanRoute(new Request("http://localhost"), ctx(target.id));
    const body = await after.json();
    expect(body.likedByMe).toBe(true);
    expect(body.engagement.likeCount).toBe(1);
  });

  it("sorts by likes with a stable id tie-break and keyset pagination", async () => {
    const author = await user("Author");
    const counts: Record<string, number> = {
      "plan-a": 3,
      "plan-b": 5,
      "plan-c": 3,
      "plan-d": 0,
      "plan-e": 5,
    };
    for (const [id, likeCount] of Object.entries(counts)) await plan(author, { id, likeCount });

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
      const response = await listPublicPlansRoute(
        new Request(
          `http://localhost/api/v1/public-plans?sort=likes&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      seen.push(...body.items.map((item: { id: string }) => item.id));
      if (!body.nextCursor) break;
      cursor = body.nextCursor;
    }
    expect(seen).toEqual(["plan-e", "plan-b", "plan-c", "plan-a", "plan-d"]);
  });

  it("keeps cursor kinds apart and rejects unknown sorts", async () => {
    const author = await user("Author");
    for (const id of ["plan-1", "plan-2", "plan-3"]) await plan(author, { id });

    const newest = await (
      await listPublicPlansRoute(new Request("http://localhost/api/v1/public-plans?limit=1"))
    ).json();
    const likes = await (
      await listPublicPlansRoute(
        new Request("http://localhost/api/v1/public-plans?sort=likes&limit=1"),
      )
    ).json();

    const wrongForLikes = await listPublicPlansRoute(
      new Request(`http://localhost/api/v1/public-plans?sort=likes&cursor=${newest.nextCursor}`),
    );
    expect(wrongForLikes.status).toBe(400);
    expect((await wrongForLikes.json()).error.code).toBe("INVALID_CURSOR");

    const wrongForNewest = await listPublicPlansRoute(
      new Request(`http://localhost/api/v1/public-plans?cursor=${likes.nextCursor}`),
    );
    expect(wrongForNewest.status).toBe(400);
    expect((await wrongForNewest.json()).error.code).toBe("INVALID_CURSOR");

    const unknown = await listPublicPlansRoute(
      new Request("http://localhost/api/v1/public-plans?sort=popular"),
    );
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error.code).toBe("VALIDATION_ERROR");
  });
});
