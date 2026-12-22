// Plan 41 L6: the trip's activity log. `recordTripActivity` runs inside the caller's transaction,
// like `notify`, so an event that rolls back leaves no line. Higher modules (expenses, planning)
// call it through `@/modules/trips/server` (L-D5).
import "server-only";

import { type Prisma, UserStatus } from "@/generated/prisma/client";
import {
  ACTIVITY_PAGE_SIZE,
  type ActivityDto,
  type ActivityInput,
  type ActivityPage,
  isActivityKind,
  parseActivityData,
} from "@/modules/trips/domain/activity";
import { requireMembership } from "@/modules/trips/server/trip-access";
import { prisma } from "@/shared/db";

/** Ghi một dòng nhật ký trong transaction của sự kiện. */
export async function recordTripActivity(
  transaction: Prisma.TransactionClient,
  input: ActivityInput,
): Promise<void> {
  const data = parseActivityData(input.type, input.data);
  // A snapshot that does not fit the schema is a programming error; the event itself still counts.
  if (!data) return;
  await transaction.tripActivity.create({
    data: {
      tripId: input.tripId,
      actorId: input.actorId,
      type: input.type,
      data: data as Prisma.InputJsonValue,
    },
  });
}

/** Điều kiện lấy các dòng cũ hơn con trỏ. */
function olderThan(row: { id: string; createdAt: Date } | null): Prisma.TripActivityWhereInput {
  if (!row) return {};
  return {
    OR: [{ createdAt: { lt: row.createdAt } }, { createdAt: row.createdAt, id: { lt: row.id } }],
  };
}

/** Lấy một trang nhật ký của chuyến đi, mới nhất trước. Chỉ thành viên xem được. */
export async function listTripActivity(
  userId: string,
  tripId: string,
  cursor?: string | null,
): Promise<ActivityPage> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    const anchor = cursor
      ? await transaction.tripActivity.findFirst({
          where: { id: cursor, tripId },
          select: { id: true, createdAt: true },
        })
      : null;
    const rows = await transaction.tripActivity.findMany({
      where: { tripId, ...olderThan(anchor) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_PAGE_SIZE + 1,
      select: {
        id: true,
        type: true,
        data: true,
        actorId: true,
        createdAt: true,
        actor: {
          select: {
            name: true,
            image: true,
            status: true,
            tripMemberships: { where: { tripId }, select: { nickname: true } },
          },
        },
      },
    });
    const page = rows.slice(0, ACTIVITY_PAGE_SIZE);
    const items = page.flatMap((row): ActivityDto[] => {
      if (!isActivityKind(row.type)) return [];
      const data = parseActivityData(row.type, row.data);
      if (!data) return [];
      const deleted = !row.actor || row.actor.status === UserStatus.DELETED;
      return [
        {
          id: row.id,
          type: row.type,
          actorId: row.actorId,
          actorName: deleted
            ? null
            : (row.actor?.tripMemberships[0]?.nickname ?? row.actor?.name ?? null),
          actorImage: deleted ? null : (row.actor?.image ?? null),
          data,
          createdAt: row.createdAt.toISOString(),
        } as ActivityDto,
      ];
    });
    return {
      items,
      nextCursor: rows.length > ACTIVITY_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
      people: await mentionedPeople(transaction, tripId, items),
    };
  });
}

/** Tên của những người được nhắc tới bằng id (biệt danh trong chuyến, rồi tên tài khoản). */
async function mentionedPeople(
  transaction: Prisma.TransactionClient,
  tripId: string,
  items: readonly ActivityDto[],
): Promise<Record<string, string>> {
  const ids = new Set<string>();
  for (const item of items) {
    if (item.type === "MEMBER_REMOVED") ids.add(item.data.userId);
    if (item.type === "PAYMENT_MARKED") {
      ids.add(item.data.fromUserId);
      ids.add(item.data.toUserId);
    }
  }
  if (!ids.size) return {};
  const users = await transaction.user.findMany({
    where: { id: { in: [...ids] }, status: { not: UserStatus.DELETED } },
    select: {
      id: true,
      name: true,
      tripMemberships: { where: { tripId }, select: { nickname: true } },
    },
  });
  const people: Record<string, string> = {};
  for (const user of users) {
    const name = user.tripMemberships[0]?.nickname ?? user.name;
    if (name) people[user.id] = name;
  }
  return people;
}
