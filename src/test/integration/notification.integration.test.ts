// Plan 40 K3: in-app notifications against PostgreSQL. Each emitter writes exactly one notification
// to the right person inside its own transaction, never to the person who acted.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { createPublicPlanComment } from "@/modules/community/server";
import { createExpenseSchema } from "@/modules/expenses/domain/validation";
import { createExpense, createSettlementPayment } from "@/modules/expenses/server";
import { NOTIFICATION_PAGE_SIZE } from "@/modules/identity/domain/notification";
import {
  countUnreadNotifications,
  listNotifications,
  markNotificationsRead,
  notify,
} from "@/modules/identity/server";
import {
  acceptTripInvite,
  createChecklistItem,
  issueTripInvite,
  updateChecklistItem,
} from "@/modules/trips/server";
import { prisma } from "@/shared/db";

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Chuyến đi có chủ và một thành viên. */
async function fixture() {
  const [owner, member, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Hà Giang",
      destination: "Hà Giang",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: new Date("2026-12-22T00:00:00.000Z"),
      currency: "VND",
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
        ],
      },
    },
  });
  return { owner, member, outsider, trip };
}

/** Lấy mọi thông báo đã lưu, gọn để so sánh. */
async function stored() {
  return prisma.notification.findMany({
    orderBy: { createdAt: "asc" },
    select: { userId: true, type: true, tripId: true, actorId: true, data: true },
  });
}

/** Dữ liệu một khoản chi chia đều. */
function expenseInput(paidBy: string, participants: string[], amount = "100000") {
  return createExpenseSchema.parse({
    paidBy,
    amount,
    description: "Lẩu cá tầm",
    splitType: "EQUAL",
    expenseDate: "2026-12-20T12:00:00.000Z",
    splits: participants.map((userId) => ({ userId })),
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("Notifications", () => {
  it("tells the owner when someone joins with an invite", async () => {
    const { owner, outsider, trip } = await fixture();
    const { token } = await issueTripInvite(owner.id, trip.id);
    await acceptTripInvite(outsider.id, token);
    expect(await stored()).toEqual([
      { userId: owner.id, type: "MEMBER_JOINED", tripId: trip.id, actorId: outsider.id, data: {} },
    ]);
    // A second accept fails (ALREADY_MEMBER) and rolls its notification back.
    await expect(acceptTripInvite(outsider.id, token)).rejects.toMatchObject({
      code: "ALREADY_MEMBER",
    });
    expect(await prisma.notification.count()).toBe(1);
  });

  it("tells everyone with a share of a new expense except the person who added it", async () => {
    const { owner, member, trip } = await fixture();
    const third = await person("Third");
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: third.id, role: TripRole.MEMBER },
    });
    const expense = await createExpense(
      owner.id,
      trip.id,
      expenseInput(owner.id, [owner.id, member.id, third.id], "90000"),
    );
    const rows = await stored();
    expect(rows.map((row) => row.userId).sort()).toEqual([member.id, third.id].sort());
    expect(rows[0]).toMatchObject({
      type: "EXPENSE_SPLIT_ADDED",
      tripId: trip.id,
      actorId: owner.id,
      data: { expenseId: expense.id, description: "Lẩu cá tầm", amount: "30000", currency: "VND" },
    });
  });

  it("tells the other side when a transfer is marked paid", async () => {
    const { owner, member, trip } = await fixture();
    await createExpense(owner.id, trip.id, expenseInput(owner.id, [owner.id, member.id]));
    await prisma.notification.deleteMany();
    await createSettlementPayment(member.id, trip.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: "50000",
    });
    expect(await stored()).toEqual([
      {
        userId: owner.id,
        type: "SETTLEMENT_MARKED_PAID",
        tripId: trip.id,
        actorId: member.id,
        data: { amount: "50000", currency: "VND", by: "payer" },
      },
    ]);
  });

  it("tells a member when a checklist item is given to them, once", async () => {
    const { owner, member, trip } = await fixture();
    // Assigning to yourself says nothing.
    const mine = await createChecklistItem(owner.id, trip.id, {
      text: "Áo mưa",
      assigneeId: owner.id,
    });
    expect(await prisma.notification.count()).toBe(0);
    await updateChecklistItem(owner.id, trip.id, mine.id, { assigneeId: member.id });
    // Ticking it, or assigning the same person again, says nothing more.
    await updateChecklistItem(member.id, trip.id, mine.id, { done: true });
    await updateChecklistItem(owner.id, trip.id, mine.id, { assigneeId: member.id });
    await createChecklistItem(owner.id, trip.id, { text: "Sạc dự phòng", assigneeId: member.id });
    const rows = await stored();
    expect(rows.map((row) => [row.userId, row.type, row.data])).toEqual([
      [member.id, "CHECKLIST_ASSIGNED", { itemId: mine.id, text: "Áo mưa" }],
      [member.id, "CHECKLIST_ASSIGNED", expect.objectContaining({ text: "Sạc dự phòng" })],
    ]);
  });

  it("tells a plan's author about comments from other people only", async () => {
    const { owner, member, trip } = await fixture();
    const plan = await prisma.publicPlan.create({
      data: {
        sourceTripId: trip.id,
        authorId: owner.id,
        authorNameSnapshot: "Owner",
        title: "Hà Giang 3 ngày",
        destination: "Hà Giang",
        durationDays: 3,
        status: PublicPlanStatus.PUBLISHED,
        snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, notes: null, items: [] }] },
        publishedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
    });
    await createPublicPlanComment(owner.id, plan.id, { content: "Cảm ơn mọi người" });
    await createPublicPlanComment(member.id, plan.id, { content: "Đẹp quá" });
    expect(await stored()).toEqual([
      {
        userId: owner.id,
        type: "PUBLIC_PLAN_COMMENTED",
        tripId: null,
        actorId: member.id,
        data: { publicPlanId: plan.id, planTitle: "Hà Giang 3 ngày" },
      },
    ]);
  });

  it("writes nothing when the event rolls back, or for inactive people", async () => {
    const { owner, member, outsider, trip } = await fixture();
    await prisma.user.update({ where: { id: outsider.id }, data: { status: UserStatus.DELETED } });
    await expect(
      prisma.$transaction(async (transaction) => {
        await notify(transaction, [
          {
            userId: member.id,
            type: "MEMBER_JOINED",
            tripId: trip.id,
            actorId: owner.id,
            data: {},
          },
        ]);
        throw new Error("event failed");
      }),
    ).rejects.toThrow("event failed");
    await prisma.$transaction((transaction) =>
      notify(transaction, [
        { userId: outsider.id, type: "MEMBER_JOINED", tripId: trip.id, data: {} },
        { userId: owner.id, type: "MEMBER_JOINED", tripId: trip.id, actorId: owner.id, data: {} },
      ]),
    );
    expect(await prisma.notification.count()).toBe(0);
  });

  it("lists newest first with live names, pages, counts and marks read", async () => {
    const { owner, member, trip } = await fixture();
    const base = Date.parse("2026-12-10T00:00:00.000Z");
    await prisma.notification.createMany({
      data: Array.from({ length: NOTIFICATION_PAGE_SIZE + 2 }, (_, index) => ({
        userId: owner.id,
        type: "MEMBER_JOINED" as const,
        tripId: trip.id,
        actorId: member.id,
        data: {},
        createdAt: new Date(base + index * 1000),
      })),
    });
    await prisma.trip.update({ where: { id: trip.id }, data: { name: "Hà Giang mùa lúa" } });

    const first = await listNotifications(owner.id);
    expect(first.items).toHaveLength(NOTIFICATION_PAGE_SIZE);
    expect(first.unreadCount).toBe(NOTIFICATION_PAGE_SIZE + 2);
    expect(first.items[0]).toMatchObject({
      type: "MEMBER_JOINED",
      tripName: "Hà Giang mùa lúa",
      actorName: "Member",
      read: false,
      createdAt: new Date(base + (NOTIFICATION_PAGE_SIZE + 1) * 1000).toISOString(),
    });
    const second = await listNotifications(owner.id, first.nextCursor);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const ids = new Set([...first.items, ...second.items].map((item) => item.id));
    expect(ids.size).toBe(NOTIFICATION_PAGE_SIZE + 2);

    // Someone else cannot mark them, and sees none of them.
    await markNotificationsRead(member.id, { all: true });
    expect(await countUnreadNotifications(owner.id)).toBe(NOTIFICATION_PAGE_SIZE + 2);
    expect((await listNotifications(member.id)).items).toEqual([]);

    expect(await markNotificationsRead(owner.id, { ids: [first.items[0].id] })).toEqual({
      unreadCount: NOTIFICATION_PAGE_SIZE + 1,
    });
    expect(await markNotificationsRead(owner.id, { all: true })).toEqual({ unreadCount: 0 });
    expect((await listNotifications(owner.id)).items[0].read).toBe(true);
  });

  it("hides a trip's notifications once the reader is no longer a member", async () => {
    const { owner, member, trip } = await fixture();
    await createExpense(owner.id, trip.id, expenseInput(owner.id, [owner.id, member.id]));
    expect(await countUnreadNotifications(member.id)).toBe(1);
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: member.id } },
    });
    expect(await countUnreadNotifications(member.id)).toBe(0);
    expect((await listNotifications(member.id)).items).toEqual([]);
  });

  it("removes old read notifications of a person when they get a new one", async () => {
    const { owner, member, trip } = await fixture();
    const now = new Date("2026-12-14T00:00:00.000Z");
    await prisma.notification.createMany({
      data: [
        {
          userId: owner.id,
          type: "MEMBER_JOINED",
          tripId: trip.id,
          data: {},
          readAt: new Date("2026-09-01T00:00:00.000Z"),
        },
        {
          userId: owner.id,
          type: "MEMBER_JOINED",
          tripId: trip.id,
          data: {},
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
        },
      ],
    });
    await prisma.$transaction((transaction) =>
      notify(
        transaction,
        [
          {
            userId: owner.id,
            type: "MEMBER_JOINED",
            tripId: trip.id,
            actorId: member.id,
            data: {},
          },
        ],
        now,
      ),
    );
    // The old read one goes; the old unread one stays.
    expect(await prisma.notification.count({ where: { userId: owner.id } })).toBe(2);
    expect(await prisma.notification.count({ where: { readAt: { not: null } } })).toBe(0);
  });
});
