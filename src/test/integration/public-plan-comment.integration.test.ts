import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in comment integration test.");
  }),
}));

import { DELETE as deleteRoute } from "@/app/api/v1/public-plans/[publicPlanId]/comments/[commentId]/route";
import {
  GET as listRoute,
  POST as postRoute,
} from "@/app/api/v1/public-plans/[publicPlanId]/comments/route";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { listPublicPlans } from "@/modules/community/server";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { RATE_LIMITS } from "@/shared/http/rate-limit";

const snapshot = {
  schemaVersion: 1 as const,
  places: [],
  days: [{ dayIndex: 1, notes: null, items: [] }],
};
const origin = new URL(getAuthEnvironment().APP_URL).origin;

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

async function user(name: string | null, status: UserStatus = UserStatus.ACTIVE) {
  return prisma.user.create({
    data: {
      name,
      email: `user-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      status,
    },
  });
}

async function plan(author: { id: string }, status: PublicPlanStatus = PublicPlanStatus.PUBLISHED) {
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
      sourceTripId: trip.id,
      authorId: author.id,
      authorNameSnapshot: "Author",
      title: "A plan",
      destination: "Da Nang",
      durationDays: 1,
      status,
      snapshot,
      publishedAt: new Date("2026-10-09T00:00:00.000Z"),
    },
  });
}

function signedInAs(userId: string | null) {
  authMock.mockResolvedValue(userId ? { user: { id: userId } } : null);
}

const ctx = (publicPlanId: string) => ({ params: Promise.resolve({ publicPlanId }) });
const ctxWithComment = (publicPlanId: string, commentId: string) => ({
  params: Promise.resolve({ publicPlanId, commentId }),
});

function list(publicPlanId: string, query = "") {
  return listRoute(
    new Request(`http://localhost/api/v1/public-plans/${publicPlanId}/comments${query}`),
    ctx(publicPlanId),
  );
}

function post(
  publicPlanId: string,
  body: unknown,
  options: { withOrigin?: boolean; contentType?: string | null; raw?: string } = {},
) {
  const { withOrigin = true, contentType = "application/json", raw } = options;
  return postRoute(
    new Request(`http://localhost/api/v1/public-plans/${publicPlanId}/comments`, {
      method: "POST",
      headers: {
        ...(withOrigin ? { origin } : {}),
        ...(contentType ? { "content-type": contentType } : {}),
      },
      body: raw ?? JSON.stringify(body),
    }),
    ctx(publicPlanId),
  );
}

function remove(publicPlanId: string, commentId: string, withOrigin = true) {
  return deleteRoute(
    new Request(`http://localhost/api/v1/public-plans/${publicPlanId}/comments/${commentId}`, {
      method: "DELETE",
      headers: withOrigin ? { origin } : {},
    }),
    ctxWithComment(publicPlanId, commentId),
  );
}

async function comment(
  publicPlanId: string,
  authorId: string,
  content: string,
  createdAt?: Date,
  deletedAt?: Date,
) {
  return prisma.publicPlanComment.create({
    data: { publicPlanId, authorId, content, createdAt, deletedAt },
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

describe("WB-B2 reading comments", () => {
  it("lets guests read, and answers 404 / 400 for bad plans and cursors", async () => {
    const author = await user("Author");
    const target = await plan(author);
    const hidden = await plan(author, PublicPlanStatus.UNPUBLISHED);
    await comment(target.id, author.id, "Hello");
    signedInAs(null);

    const ok = await list(target.id);
    expect(ok.status).toBe(200);
    expect((await ok.json()).items).toHaveLength(1);

    for (const id of [hidden.id, "missing-plan"]) {
      const response = await list(id);
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("PUBLIC_PLAN_NOT_FOUND");
    }
    const badCursor = await list(target.id, "?cursor=not+a+cursor");
    expect(badCursor.status).toBe(400);
    expect((await badCursor.json()).error.code).toBe("INVALID_CURSOR");
    expect((await list(target.id, "?limit=51")).status).toBe(400);
  });

  it("orders newest first and paginates without gaps, ties broken by id", async () => {
    const author = await user("Author");
    const target = await plan(author);
    signedInAs(null);
    const base = new Date("2026-11-03T10:00:00.000Z").getTime();
    const created = [];
    for (let index = 0; index < 5; index += 1) {
      // Comments 3 and 4 share one timestamp to exercise the id tie-break.
      const at = new Date(base + Math.min(index, 3) * 60_000);
      created.push(await comment(target.id, author.id, `c${index}`, at));
    }
    const expected = [...created]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .map((row) => row.id);

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
      const response = await list(target.id, `?limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      const body = await response.json();
      seen.push(...body.items.map((item: { id: string }) => item.id));
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(expected);
  });

  it("hides deleted comments and banned authors, and names deleted accounts", async () => {
    const author = await user("Author");
    const target = await plan(author);
    const active = await user("Lan");
    const banned = await user("Banned");
    const leaver = await user("Real Name", UserStatus.DELETED);
    const nameless = await user(null);
    await comment(target.id, active.id, "visible", new Date("2026-11-03T10:04:00.000Z"));
    await comment(target.id, banned.id, "banned author", new Date("2026-11-03T10:03:00.000Z"));
    await comment(target.id, leaver.id, "from a leaver", new Date("2026-11-03T10:02:00.000Z"));
    await comment(target.id, nameless.id, "no name", new Date("2026-11-03T10:01:00.000Z"));
    await comment(
      target.id,
      active.id,
      "removed",
      new Date("2026-11-03T10:00:00.000Z"),
      new Date(),
    );
    await prisma.user.update({ where: { id: banned.id }, data: { status: UserStatus.BANNED } });
    signedInAs(null);

    const body = await (await list(target.id)).json();
    expect(body.items.map((item: { content: string }) => item.content)).toEqual([
      "visible",
      "from a leaver",
      "no name",
    ]);
    expect(body.items[0].author).toMatchObject({ name: "Lan", deleted: false });
    expect(body.items[1].author).toMatchObject({ name: "Deleted user", deleted: true });
    expect(body.items[2].author).toMatchObject({ name: "Traveler", deleted: false });

    // Lifting the ban shows the comment again (nothing was modified).
    await prisma.user.update({ where: { id: banned.id }, data: { status: UserStatus.ACTIVE } });
    const after = await (await list(target.id)).json();
    expect(after.items.map((item: { content: string }) => item.content)).toContain("banned author");
  });

  it("never exposes user ids, emails or images, and seeds avatars one way", async () => {
    const author = await user("Author");
    const other = await user("Other");
    const target = await plan(author);
    await comment(target.id, author.id, "a");
    await comment(target.id, other.id, "b");
    signedInAs(null);

    const first = await (await list(target.id)).json();
    const second = await (await list(target.id)).json();
    expect(
      first.items.map((item: { author: { avatarSeed: string } }) => item.author.avatarSeed),
    ).toEqual(
      second.items.map((item: { author: { avatarSeed: string } }) => item.author.avatarSeed),
    );
    const seeds = first.items.map(
      (item: { author: { avatarSeed: string } }) => item.author.avatarSeed,
    );
    expect(new Set(seeds).size).toBe(2);
    for (const seed of seeds) expect(seed).toMatch(/^[0-9a-f]{16}$/);
    expect(seeds).not.toContain(author.id);

    const serialized = JSON.stringify(first);
    for (const secret of [author.id, other.id, author.email, "authorId", "email", "image"]) {
      expect(serialized).not.toContain(secret);
    }
    expect(Object.keys(first.items[0]).sort()).toEqual(
      ["author", "canDelete", "content", "createdAt", "id", "isMine"].sort(),
    );
  });

  it("computes isMine and canDelete for the viewer", async () => {
    const planAuthor = await user("Plan author");
    const writer = await user("Writer");
    const stranger = await user("Stranger");
    const target = await plan(planAuthor);
    await comment(target.id, writer.id, "mine");

    const flags = async (viewer: string | null) => {
      signedInAs(viewer);
      const [item] = (await (await list(target.id)).json()).items;
      return [item.isMine, item.canDelete];
    };
    expect(await flags(null)).toEqual([false, false]);
    expect(await flags(writer.id)).toEqual([true, true]);
    expect(await flags(planAuthor.id)).toEqual([false, true]);
    expect(await flags(stranger.id)).toEqual([false, false]);
  });
});

describe("WB-B2 posting comments", () => {
  it("rejects guests, wrong origins and disabled accounts", async () => {
    const author = await user("Author");
    const target = await plan(author);

    signedInAs(null);
    expect((await post(target.id, { content: "hi" })).status).toBe(401);

    const writer = await user("Writer");
    signedInAs(writer.id);
    const badOrigin = await post(target.id, { content: "hi" }, { withOrigin: false });
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).error.code).toBe("INVALID_ORIGIN");

    for (const status of [UserStatus.DELETED, UserStatus.BANNED]) {
      const disabled = await user("Disabled", status);
      signedInAs(disabled.id);
      const response = await post(target.id, { content: "hi" });
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    }
    expect(await prisma.publicPlanComment.count()).toBe(0);
  });

  it("answers 404 for unpublished and missing plans", async () => {
    const author = await user("Author");
    const hidden = await plan(author, PublicPlanStatus.UNPUBLISHED);
    signedInAs(author.id);
    for (const id of [hidden.id, "missing-plan"]) {
      const response = await post(id, { content: "hi" });
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("PUBLIC_PLAN_NOT_FOUND");
    }
  });

  it("validates the body", async () => {
    const author = await user("Author");
    const target = await plan(author);
    signedInAs(author.id);

    for (const body of [
      { content: "" },
      { content: "   " },
      { content: "x".repeat(1001) },
      { content: "ok", extra: true },
      {},
    ]) {
      const response = await post(target.id, body);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    }
    const notJson = await post(target.id, null, { contentType: "text/plain", raw: "hello" });
    expect(notJson.status).toBe(400);
    expect((await notJson.json()).error.code).toBe("INVALID_JSON");
    expect(await prisma.publicPlanComment.count()).toBe(0);
  });

  it("creates a trimmed comment and returns it for its author", async () => {
    const author = await user("Author");
    const writer = await user("Writer");
    const target = await plan(author);
    signedInAs(writer.id);

    const response = await post(target.id, { content: "  Great food stops!\nSecond line  " });
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({
      content: "Great food stops!\nSecond line",
      author: { name: "Writer", deleted: false },
      isMine: true,
      canDelete: true,
    });
    expect(body.author.avatarSeed).toMatch(/^[0-9a-f]{16}$/);

    const exact = await post(target.id, { content: "x".repeat(1000) });
    expect(exact.status).toBe(201);

    const page = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    expect(page.items[0].engagement.commentCount).toBe(2);
  });

  it("limits comments to 10 per hour per user", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const author = await user("Author");
    const writer = await user("Writer");
    const target = await plan(author);
    signedInAs(writer.id);

    for (let call = 0; call < RATE_LIMITS.publicPlanComment.limit; call += 1) {
      expect((await post(target.id, { content: `c${call}` })).status).toBe(201);
    }
    const blocked = await post(target.id, { content: "one too many" });
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(await prisma.publicPlanComment.count()).toBe(RATE_LIMITS.publicPlanComment.limit);
  });
});

describe("WB-B2 deleting comments", () => {
  it("lets the writer and the plan author delete, and nobody else", async () => {
    const planAuthor = await user("Plan author");
    const writer = await user("Writer");
    const stranger = await user("Stranger");
    const target = await plan(planAuthor);
    const own = await comment(target.id, writer.id, "mine");
    const other = await comment(target.id, writer.id, "also mine");

    signedInAs(stranger.id);
    const denied = await remove(target.id, own.id);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error.code).toBe("FORBIDDEN");

    signedInAs(null);
    expect((await remove(target.id, own.id)).status).toBe(401);

    signedInAs(writer.id);
    expect((await remove(target.id, own.id)).status).toBe(204);

    signedInAs(planAuthor.id);
    expect((await remove(target.id, other.id)).status).toBe(204);

    signedInAs(null);
    expect((await (await list(target.id)).json()).items).toEqual([]);
  });

  it("soft deletes: the row and its text stay, repeating is a no-op", async () => {
    const planAuthor = await user("Plan author");
    const writer = await user("Writer");
    const target = await plan(planAuthor);
    const row = await comment(target.id, writer.id, "keep this text");
    signedInAs(writer.id);

    expect((await remove(target.id, row.id)).status).toBe(204);
    const afterFirst = await prisma.publicPlanComment.findUniqueOrThrow({ where: { id: row.id } });
    expect(afterFirst.deletedAt).not.toBeNull();
    expect(afterFirst.content).toBe("keep this text");

    expect((await remove(target.id, row.id)).status).toBe(204);
    const afterSecond = await prisma.publicPlanComment.findUniqueOrThrow({ where: { id: row.id } });
    expect(afterSecond.deletedAt).toEqual(afterFirst.deletedAt);

    const page = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    expect(page.items[0].engagement.commentCount).toBe(0);
  });

  it("answers 404 for a comment of another plan, unknown comments and hidden plans", async () => {
    const planAuthor = await user("Plan author");
    const first = await plan(planAuthor);
    const second = await plan(planAuthor);
    const hidden = await plan(planAuthor, PublicPlanStatus.UNPUBLISHED);
    const row = await comment(first.id, planAuthor.id, "on the first plan");
    signedInAs(planAuthor.id);

    const wrongPlan = await remove(second.id, row.id);
    expect(wrongPlan.status).toBe(404);
    expect((await wrongPlan.json()).error.code).toBe("COMMENT_NOT_FOUND");
    expect((await remove(first.id, "missing-comment")).status).toBe(404);

    const hiddenPlan = await remove(hidden.id, row.id);
    expect(hiddenPlan.status).toBe(404);
    expect((await hiddenPlan.json()).error.code).toBe("PUBLIC_PLAN_NOT_FOUND");
    expect(
      (await prisma.publicPlanComment.findUniqueOrThrow({ where: { id: row.id } })).deletedAt,
    ).toBeNull();
  });

  it("rejects cross-origin deletes and disabled accounts", async () => {
    const planAuthor = await user("Plan author");
    const target = await plan(planAuthor);
    const row = await comment(target.id, planAuthor.id, "mine");

    signedInAs(planAuthor.id);
    const badOrigin = await remove(target.id, row.id, false);
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).error.code).toBe("INVALID_ORIGIN");

    await prisma.user.update({ where: { id: planAuthor.id }, data: { status: UserStatus.BANNED } });
    const disabled = await remove(target.id, row.id);
    expect(disabled.status).toBe(403);
    expect((await disabled.json()).error.code).toBe("ACCOUNT_DISABLED");
  });
});

describe("WB-B2 database checks", () => {
  it("rejects empty, blank and over-long content even outside the service", async () => {
    const author = await user("Author");
    const target = await plan(author);
    for (const content of ["", "   ", "x".repeat(1001)]) {
      await expect(comment(target.id, author.id, content)).rejects.toThrow();
    }
    await expect(comment(target.id, author.id, "x".repeat(1000))).resolves.toBeTruthy();
  });
});
