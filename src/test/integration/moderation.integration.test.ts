import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as queueRoute } from "@/app/api/v1/admin/reports/route";
import { POST as reinstateRoute } from "@/app/api/v1/admin/public-plans/[publicPlanId]/reinstate/route";
import { POST as resolveRoute } from "@/app/api/v1/admin/reports/resolve/route";
import { POST as reportRoute } from "@/app/api/v1/public-plans/[publicPlanId]/reports/route";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import type { ReportQueueDto } from "@/modules/community/domain/moderation";
import { getTripPublication, publishPlan, unpublishPlan } from "@/modules/community/server";
import { isAdmin } from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;
const previousAdmins = process.env.ADMIN_EMAILS;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.itinerary.deleteMany();
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Plan công khai có một bình luận, cùng người báo cáo và quản trị viên. */
async function fixture() {
  const [author, commenter, readerA, readerB, admin] = await Promise.all([
    person("Author"),
    person("Commenter"),
    person("ReaderA"),
    person("ReaderB"),
    person("Admin"),
  ]);
  process.env.ADMIN_EMAILS = ` other@example.com , ${admin.email.toUpperCase()} `;
  const trip = await prisma.trip.create({
    data: {
      name: "Hội An",
      destination: "Hội An",
      startDate: new Date("2026-05-01T00:00:00.000Z"),
      endDate: new Date("2026-05-01T00:00:00.000Z"),
      createdBy: author.id,
      members: { create: { userId: author.id, role: TripRole.OWNER } },
    },
  });
  const plan = await prisma.publicPlan.create({
    data: {
      sourceTripId: trip.id,
      authorId: author.id,
      authorNameSnapshot: "Lan",
      title: "Ba ngày ở Hội An",
      destination: "Hội An",
      durationDays: 1,
      status: PublicPlanStatus.PUBLISHED,
      snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, notes: null, items: [] }] },
      publishedAt: new Date("2026-10-09T00:00:00.000Z"),
    },
  });
  const comment = await prisma.publicPlanComment.create({
    data: { publicPlanId: plan.id, authorId: commenter.id, content: "Buy followers here" },
  });
  return { author, commenter, readerA, readerB, admin, plan, comment };
}

/** Gửi một báo cáo với tư cách người đọc. */
async function report(userId: string, publicPlanId: string, body: Record<string, unknown>) {
  authMock.mockResolvedValue({ user: { id: userId } });
  const response = await reportRoute(
    new Request(`${origin}/api/v1/public-plans/${publicPlanId}/reports`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ publicPlanId }) },
  );
  expect(response.status).toBe(201);
}

/** Đọc hàng đợi báo cáo với tư cách một người. */
async function queue(userId: string, status = "open") {
  authMock.mockResolvedValue({ user: { id: userId } });
  return queueRoute(new Request(`${origin}/api/v1/admin/reports?status=${status}`));
}

/** Đóng một nhóm báo cáo với tư cách một người. */
async function resolve(userId: string, body: Record<string, unknown>) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return resolveRoute(
    new Request(`${origin}/api/v1/admin/reports/resolve`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** Cho quản trị viên (hoặc người khác) bỏ chặn chia sẻ lại một plan. */
async function reinstate(userId: string, publicPlanId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return reinstateRoute(
    new Request(`${origin}/api/v1/admin/public-plans/${publicPlanId}/reinstate`, {
      method: "POST",
      headers: { origin },
    }),
    { params: Promise.resolve({ publicPlanId }) },
  );
}

/** Tác giả xuất bản lại chuyến đi (đồng bộ lịch trình được thay bằng hàm giả). */
async function republish(userId: string, tripId: string) {
  await prisma.yjsDocument.upsert({
    where: { tripId },
    create: { tripId, docState: Buffer.from(oneDayDocument()) },
    update: {},
  });
  return publishPlan(
    userId,
    tripId,
    { title: "Ba ngày ở Hội An", description: null, destination: "Hội An", showSpend: false },
    { sync: async (id) => ({ tripId: id, dayCount: 1 }) },
  );
}

/** Tài liệu lịch trình một ngày. */
function oneDayDocument() {
  return encodePlanDocument({
    schemaVersion: 1,
    days: [{ id: "day-1", dayIndex: 1, date: "2026-05-01", notes: null, items: [] }],
  });
}

beforeEach(clean);
afterEach(() => {
  if (previousAdmins === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = previousAdmins;
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("admin report queue (plan 41 L14b)", () => {
  it("is only for active accounts listed in ADMIN_EMAILS", async () => {
    const { readerA, admin } = await fixture();
    expect(await isAdmin(admin.id)).toBe(true);
    expect(await isAdmin(readerA.id)).toBe(false);
    expect((await queue(readerA.id)).status).toBe(404);
    expect(
      (await resolve(readerA.id, { publicPlanId: "x", commentId: null, action: "DISMISS" })).status,
    ).toBe(404);

    await prisma.user.update({ where: { id: admin.id }, data: { status: UserStatus.BANNED } });
    expect(await isAdmin(admin.id)).toBe(false);
    await prisma.user.update({ where: { id: admin.id }, data: { status: UserStatus.ACTIVE } });

    delete process.env.ADMIN_EMAILS;
    expect(await isAdmin(admin.id)).toBe(false);
    expect((await queue(admin.id)).status).toBe(404);
  });

  it("groups open reports by target, most reported first", async () => {
    const { readerA, readerB, admin, plan, comment } = await fixture();
    await report(readerA.id, plan.id, { reason: "spam", note: "Hotel ads" });
    await report(readerA.id, plan.id, { commentId: comment.id, reason: "spam" });
    await report(readerB.id, plan.id, { commentId: comment.id, reason: "offensive", note: "Rude" });

    const response = await queue(admin.id);
    expect(response.status).toBe(200);
    const body = (await response.json()) as ReportQueueDto;
    expect(body.status).toBe("open");
    expect(body.items).toHaveLength(2);
    const [first, second] = body.items;
    expect(first.comment).toEqual({
      id: comment.id,
      content: "Buy followers here",
      authorName: "Commenter",
      deleted: false,
    });
    expect(first.reportCount).toBe(2);
    expect(first.reasons).toEqual({ spam: 1, offensive: 1 });
    expect(first.notes).toEqual(["Rude"]);
    expect(second).toMatchObject({
      publicPlanId: plan.id,
      planTitle: "Ba ngày ở Hội An",
      planStatus: "PUBLISHED",
      planAuthorName: "Lan",
      comment: null,
      reportCount: 1,
      notes: ["Hotel ads"],
      resolution: null,
    });
    // Reporter identities are not part of the queue.
    expect(JSON.stringify(body)).not.toContain(readerA.id);
  });

  it("dismisses a comment group and keeps the comment", async () => {
    const { readerA, admin, plan, comment } = await fixture();
    await report(readerA.id, plan.id, { commentId: comment.id, reason: "spam" });

    const response = await resolve(admin.id, {
      publicPlanId: plan.id,
      commentId: comment.id,
      action: "DISMISS",
    });
    expect(response.status).toBe(204);
    expect(
      (await prisma.publicPlanComment.findUniqueOrThrow({ where: { id: comment.id } })).deletedAt,
    ).toBeNull();
    const row = await prisma.contentReport.findFirstOrThrow();
    expect(row).toMatchObject({ resolution: "DISMISSED", resolvedBy: admin.id });
    expect(((await (await queue(admin.id)).json()) as ReportQueueDto).items).toEqual([]);
    const resolved = (await (await queue(admin.id, "resolved")).json()) as ReportQueueDto;
    expect(resolved.items[0].resolution?.action).toBe("DISMISSED");

    // Nothing open any more for that comment.
    const again = await resolve(admin.id, {
      publicPlanId: plan.id,
      commentId: comment.id,
      action: "DISMISS",
    });
    expect(again.status).toBe(404);
    expect((await again.json()).error.code).toBe("REPORT_NOT_FOUND");
  });

  it("hides a reported comment", async () => {
    const { readerA, admin, plan, comment } = await fixture();
    await report(readerA.id, plan.id, { commentId: comment.id, reason: "offensive" });
    await report(readerA.id, plan.id, { reason: "misleading" });

    expect(
      (await resolve(admin.id, { publicPlanId: plan.id, commentId: comment.id, action: "REMOVE" }))
        .status,
    ).toBe(204);
    expect(
      (await prisma.publicPlanComment.findUniqueOrThrow({ where: { id: comment.id } })).deletedAt,
    ).not.toBeNull();
    // The plan report stays open; the plan stays published.
    const open = (await (await queue(admin.id)).json()) as ReportQueueDto;
    expect(open.items.map((item) => item.comment)).toEqual([null]);
    expect((await prisma.publicPlan.findUniqueOrThrow({ where: { id: plan.id } })).status).toBe(
      PublicPlanStatus.PUBLISHED,
    );
  });

  it("unpublishes a reported plan and closes every open report on it", async () => {
    const { readerA, readerB, admin, plan, comment } = await fixture();
    await report(readerA.id, plan.id, { reason: "spam" });
    await report(readerB.id, plan.id, { commentId: comment.id, reason: "spam" });

    expect(
      (await resolve(admin.id, { publicPlanId: plan.id, commentId: null, action: "REMOVE" }))
        .status,
    ).toBe(204);
    expect((await prisma.publicPlan.findUniqueOrThrow({ where: { id: plan.id } })).status).toBe(
      PublicPlanStatus.UNPUBLISHED,
    );
    expect(await prisma.contentReport.count({ where: { resolvedAt: null } })).toBe(0);
    expect(await prisma.contentReport.count({ where: { resolution: "REMOVED" } })).toBe(2);
    const resolved = (await (await queue(admin.id, "resolved")).json()) as ReportQueueDto;
    expect(resolved.items).toHaveLength(2);
    expect(resolved.items.every((item) => item.planStatus === "UNPUBLISHED")).toBe(true);
  });

  it("keeps a removed plan from being published again until an admin allows it (L14c)", async () => {
    const { author, readerA, admin, plan } = await fixture();
    await report(readerA.id, plan.id, { reason: "spam" });
    expect(
      (await resolve(admin.id, { publicPlanId: plan.id, commentId: null, action: "REMOVE" }))
        .status,
    ).toBe(204);
    const stored = await prisma.publicPlan.findUniqueOrThrow({ where: { id: plan.id } });
    expect(stored).toMatchObject({ status: PublicPlanStatus.UNPUBLISHED, removedBy: admin.id });
    expect(stored.removedAt).not.toBeNull();

    // The author hears about it, with no actor and a link to the trip.
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: author.id } });
    expect(note).toMatchObject({
      type: "PUBLIC_PLAN_REMOVED",
      tripId: plan.sourceTripId,
      actorId: null,
      data: { publicPlanId: plan.id, planTitle: "Ba ngày ở Hội An" },
    });

    await expect(republish(author.id, plan.sourceTripId!)).rejects.toMatchObject({
      code: "PUBLICATION_REMOVED",
      status: 403,
    });
    expect((await getTripPublication(author.id, plan.sourceTripId!)).removed).toBe(true);
    const resolved = (await (await queue(admin.id, "resolved")).json()) as ReportQueueDto;
    expect(resolved.items[0].planRemoved).toBe(true);

    // Only an admin can lift it; lifting twice says there is nothing to lift.
    expect((await reinstate(readerA.id, plan.id)).status).toBe(404);
    expect((await reinstate(admin.id, plan.id)).status).toBe(204);
    const again = await reinstate(admin.id, plan.id);
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe("PLAN_NOT_REMOVED");

    // Reinstating does not publish; the author does.
    expect((await getTripPublication(author.id, plan.sourceTripId!)).status).toBe("UNPUBLISHED");
    const { publication } = await republish(author.id, plan.sourceTripId!);
    expect(publication).toMatchObject({ status: "PUBLISHED", removed: false });
  });

  it("also blocks a plan the author had already stopped sharing", async () => {
    const { author, readerA, admin, plan } = await fixture();
    await report(readerA.id, plan.id, { reason: "offensive" });
    await unpublishPlan(author.id, plan.sourceTripId!);

    expect(
      (await resolve(admin.id, { publicPlanId: plan.id, commentId: null, action: "REMOVE" }))
        .status,
    ).toBe(204);
    expect(
      (await prisma.publicPlan.findUniqueOrThrow({ where: { id: plan.id } })).removedAt,
    ).not.toBeNull();
    await expect(republish(author.id, plan.sourceTripId!)).rejects.toMatchObject({
      code: "PUBLICATION_REMOVED",
    });
  });

  it("refuses a removed plan that is published at the database level", async () => {
    const { admin, plan } = await fixture();
    await expect(
      prisma.publicPlan.update({
        where: { id: plan.id },
        data: { removedAt: new Date(), removedBy: admin.id },
      }),
    ).rejects.toThrow();
  });
});

describe("reports about one photo (plan 41 L21)", () => {
  /** Thêm hai ảnh đang công khai vào plan mẫu. */
  async function withPhotos() {
    const base = await fixture();
    const tripId = base.plan.sourceTripId!;
    const photos = [];
    for (const position of [0, 1]) {
      photos.push(
        await prisma.tripPhoto.create({
          data: {
            tripId,
            uploadedBy: base.author.id,
            storageKey: `trips/p${position}.webp`,
            url: `https://photos.test/p${position}.webp`,
            contentType: "image/webp",
            sizeBytes: 10,
            width: 16,
            height: 12,
            position,
            publishedPosition: position,
          },
        }),
      );
    }
    return { ...base, photos };
  }

  it("groups them apart from the plan; removing takes only that photo off Explore for good", async () => {
    const { readerA, readerB, admin, plan, photos } = await withPhotos();
    const [bad, good] = photos;
    await report(readerA.id, plan.id, { photoUrl: bad!.url, reason: "offensive" });
    await report(readerB.id, plan.id, { photoUrl: bad!.url, reason: "offensive" });
    await report(readerA.id, plan.id, { reason: "spam" });

    const open = (await (await queue(admin.id)).json()) as ReportQueueDto;
    expect(open.items).toHaveLength(2);
    expect(open.items[0]).toMatchObject({
      reportCount: 2,
      comment: null,
      photo: { id: bad!.id, url: bad!.url, hidden: false },
    });
    expect(open.items[1]).toMatchObject({ reportCount: 1, photo: null });

    const response = await resolve(admin.id, {
      publicPlanId: plan.id,
      commentId: null,
      photoId: bad!.id,
      action: "REMOVE",
    });
    expect(response.status).toBe(204);

    const rows = await prisma.tripPhoto.findMany({ orderBy: { position: "asc" } });
    expect(rows.map((row) => [row.id, row.publishedPosition, row.shareable])).toEqual([
      [bad!.id, null, false],
      [good!.id, 0, true],
    ]);
    expect(rows[0]!.publicBlockedAt).toBeInstanceOf(Date);
    // The plan stays public and its own report stays open.
    expect((await prisma.publicPlan.findUniqueOrThrow({ where: { id: plan.id } })).status).toBe(
      PublicPlanStatus.PUBLISHED,
    );
    const left = (await (await queue(admin.id)).json()) as ReportQueueDto;
    expect(left.items.map((item) => item.photo)).toEqual([null]);
    const done = (await (await queue(admin.id, "resolved")).json()) as ReportQueueDto;
    expect(done.items[0]).toMatchObject({ photo: { id: bad!.id, hidden: true } });
  });

  it("refuses a private photo, the author's own report, and a comment with a photo", async () => {
    const { readerA, author, plan, photos, comment } = await withPhotos();
    await prisma.tripPhoto.update({
      where: { id: photos[1]!.id },
      data: { publishedPosition: null },
    });
    /** Gửi báo cáo và trả về trạng thái. */
    const status = async (userId: string, body: Record<string, unknown>) => {
      authMock.mockResolvedValue({ user: { id: userId } });
      return (
        await reportRoute(
          new Request(`${origin}/api/v1/public-plans/${plan.id}/reports`, {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ reason: "other", ...body }),
          }),
          { params: Promise.resolve({ publicPlanId: plan.id }) },
        )
      ).status;
    };
    expect(await status(readerA.id, { photoUrl: photos[1]!.url })).toBe(404);
    expect(await status(author.id, { photoUrl: photos[0]!.url })).toBe(409);
    expect(await status(readerA.id, { photoUrl: photos[0]!.url, commentId: comment.id })).toBe(400);
    expect(await prisma.contentReport.count()).toBe(0);
  });
});
