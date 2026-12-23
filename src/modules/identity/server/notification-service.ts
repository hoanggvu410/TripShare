// Plan 40 K3: in-app notifications. `notify` runs inside the caller's transaction, so an event that
// rolls back leaves no notification. Nothing polls (K-D7): the bell asks on load, on open and when
// the tab comes back.
import "server-only";

import { type Prisma, UserStatus } from "@/generated/prisma/client";
import {
  type MarkNotificationsReadInput,
  NOTIFICATION_PAGE_SIZE,
  NOTIFICATION_RETENTION_DAYS,
  type NotificationData,
  type NotificationDto,
  type NotificationKind,
  type NotificationPageDto,
  parseNotificationData,
} from "@/modules/identity/domain/notification";
import { schedulePush } from "@/modules/identity/server/push-service";
import { prisma } from "@/shared/db";

export type NotifyInput = {
  [K in NotificationKind]: {
    userId: string;
    type: K;
    tripId?: string | null;
    actorId?: string | null;
    data: NotificationData<K>;
  };
}[NotificationKind];

/**
 * Notifications of a trip are shown only while the reader is still a member of it, so a removed
 * member stops seeing that trip's names.
 */
/** Điều kiện chỉ lấy thông báo người đọc còn được xem. */
function visibleTo(userId: string): Prisma.NotificationWhereInput {
  return {
    userId,
    OR: [{ tripId: null }, { trip: { members: { some: { userId } } } }],
  };
}

/** Ghi thông báo trong transaction của sự kiện; bỏ qua người tự làm và tài khoản không hoạt động. */
export async function notify(
  transaction: Prisma.TransactionClient,
  inputs: readonly NotifyInput[],
  now = new Date(),
): Promise<void> {
  const seen = new Set<string>();
  const wanted = inputs.filter((input) => {
    if (input.actorId && input.actorId === input.userId) return false;
    const key = `${input.userId}\u0000${input.type}\u0000${input.tripId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!wanted.length) return;
  const active = new Set(
    (
      await transaction.user.findMany({
        where: {
          id: { in: [...new Set(wanted.map((input) => input.userId))] },
          status: UserStatus.ACTIVE,
        },
        select: { id: true },
      })
    ).map((user) => user.id),
  );
  const rows = wanted.filter((input) => active.has(input.userId));
  if (!rows.length) return;
  const created = await transaction.notification.createManyAndReturn({
    select: { id: true },
    data: rows.map((input) => ({
      userId: input.userId,
      type: input.type,
      tripId: input.tripId ?? null,
      actorId: input.actorId ?? null,
      data: input.data,
      createdAt: now,
    })),
  });
  // Housekeeping without a cron: old read notifications of these readers go.
  const cutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await transaction.notification.deleteMany({
    where: { userId: { in: [...active] }, readAt: { lt: cutoff } },
  });
  // Plan 41 L16: pushed after the response, only if this transaction committed.
  schedulePush(created.map((row) => row.id));
}

/** Đếm thông báo chưa đọc. */
export async function countUnreadNotifications(userId: string): Promise<number> {
  return prisma.notification.count({ where: { ...visibleTo(userId), readAt: null } });
}

/** Lấy một trang thông báo, mới nhất trước. */
export async function listNotifications(
  userId: string,
  cursor?: string | null,
): Promise<NotificationPageDto> {
  const where = visibleTo(userId);
  const [rows, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: cursor ? { AND: [where, olderThan(await cursorRow(userId, cursor))] } : where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: NOTIFICATION_PAGE_SIZE + 1,
      select: {
        id: true,
        type: true,
        tripId: true,
        data: true,
        readAt: true,
        createdAt: true,
        trip: { select: { name: true } },
        actor: { select: { name: true, status: true } },
      },
    }),
    countUnreadNotifications(userId),
  ]);
  const page = rows.slice(0, NOTIFICATION_PAGE_SIZE);
  const items = page.flatMap((row): NotificationDto[] => {
    const data = parseNotificationData(row.type, row.data);
    if (!data) return [];
    return [
      {
        id: row.id,
        type: row.type,
        tripId: row.tripId,
        tripName: row.trip?.name ?? null,
        actorName: row.actor?.status === UserStatus.DELETED ? null : (row.actor?.name ?? null),
        data,
        read: row.readAt !== null,
        createdAt: row.createdAt.toISOString(),
      } as NotificationDto,
    ];
  });
  return {
    items,
    nextCursor: rows.length > NOTIFICATION_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    unreadCount,
  };
}

/** Lấy mốc thời gian của con trỏ trang; con trỏ lạ thì coi như không có. */
async function cursorRow(userId: string, cursor: string) {
  return prisma.notification.findFirst({
    where: { id: cursor, userId },
    select: { id: true, createdAt: true },
  });
}

/** Điều kiện lấy các thông báo cũ hơn con trỏ. */
function olderThan(row: { id: string; createdAt: Date } | null): Prisma.NotificationWhereInput {
  if (!row) return {};
  return {
    OR: [{ createdAt: { lt: row.createdAt } }, { createdAt: row.createdAt, id: { lt: row.id } }],
  };
}

/** Đánh dấu đã đọc một số thông báo hoặc tất cả; trả về số chưa đọc còn lại. */
export async function markNotificationsRead(
  userId: string,
  input: MarkNotificationsReadInput,
  now = new Date(),
): Promise<{ unreadCount: number }> {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...("ids" in input ? { id: { in: input.ids } } : {}) },
    data: { readAt: now },
  });
  return { unreadCount: await countUnreadNotifications(userId) };
}
