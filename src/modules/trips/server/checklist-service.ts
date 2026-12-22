// Trip checklist (2026-12-13). Every member may add items, tick them and assign them; only the
// person who added an item or the OWNER may change its text or delete it.
import "server-only";

import { Prisma, TripRole } from "@/generated/prisma/client";
import {
  CHECKLIST_ERRORS,
  CHECKLIST_MAX_ITEMS,
  type ChecklistItemDto,
  type CreateChecklistItemInput,
  type CreateChecklistItemsInput,
  newChecklistTexts,
  type UpdateChecklistItemInput,
} from "@/modules/trips/domain/checklist";
import { requireMembership } from "@/modules/trips/server/trip-access";
import { notificationSnippet } from "@/modules/identity/domain/notification";
import { notify } from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const itemSelect = {
  id: true,
  text: true,
  assigneeId: true,
  doneAt: true,
  createdBy: true,
  createdAt: true,
} satisfies Prisma.TripChecklistItemSelect;

type ItemRow = Prisma.TripChecklistItemGetPayload<{ select: typeof itemSelect }>;

/** Đổi bản ghi thành DTO; người được giao đã rời chuyến đi thì coi như chưa giao. */
function toDto(row: ItemRow, memberIds: ReadonlySet<string>): ChecklistItemDto {
  return {
    id: row.id,
    text: row.text,
    assigneeId: row.assigneeId && memberIds.has(row.assigneeId) ? row.assigneeId : null,
    done: row.doneAt !== null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Lấy tập id thành viên hiện tại của chuyến đi. */
async function memberIdsOf(transaction: Prisma.TransactionClient, tripId: string) {
  const members = await transaction.tripMember.findMany({
    where: { tripId },
    select: { userId: true },
  });
  return new Set(members.map((member) => member.userId));
}

/** Kiểm tra người được giao là thành viên hiện tại. */
function assertAssignee(assigneeId: string | null | undefined, memberIds: ReadonlySet<string>) {
  if (assigneeId && !memberIds.has(assigneeId)) {
    throw new AppError(CHECKLIST_ERRORS.INVALID_ASSIGNEE);
  }
}

/** Báo cho người vừa được giao việc (không báo khi tự giao cho mình). */
async function notifyAssignee(
  transaction: Prisma.TransactionClient,
  actorId: string,
  tripId: string,
  row: ItemRow,
) {
  if (!row.assigneeId) return;
  await notify(transaction, [
    {
      userId: row.assigneeId,
      type: "CHECKLIST_ASSIGNED",
      tripId,
      actorId,
      data: { itemId: row.id, text: notificationSnippet(row.text) },
    },
  ]);
}

/** Lấy danh sách chuẩn bị của chuyến đi, cũ nhất trước. */
export async function listChecklist(userId: string, tripId: string): Promise<ChecklistItemDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    const [rows, memberIds] = await Promise.all([
      transaction.tripChecklistItem.findMany({
        where: { tripId },
        select: itemSelect,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      memberIdsOf(transaction, tripId),
    ]);
    return rows.map((row) => toDto(row, memberIds));
  });
}

/** Thêm một việc vào danh sách chuẩn bị. */
export async function createChecklistItem(
  userId: string,
  tripId: string,
  input: CreateChecklistItemInput,
): Promise<ChecklistItemDto> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    // Serializes concurrent adds so the cap holds.
    await transaction.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
    const [count, memberIds] = await Promise.all([
      transaction.tripChecklistItem.count({ where: { tripId } }),
      memberIdsOf(transaction, tripId),
    ]);
    if (count >= CHECKLIST_MAX_ITEMS) throw new AppError(CHECKLIST_ERRORS.CHECKLIST_FULL);
    assertAssignee(input.assigneeId, memberIds);
    const row = await transaction.tripChecklistItem.create({
      data: {
        tripId,
        text: input.text,
        assigneeId: input.assigneeId ?? null,
        createdBy: userId,
      },
      select: itemSelect,
    });
    await notifyAssignee(transaction, userId, tripId, row);
    return toDto(row, memberIds);
  });
}

/** Thêm nhiều việc một lần (mẫu danh sách); bỏ qua việc đã có. Trả về các việc vừa thêm. */
export async function createChecklistItems(
  userId: string,
  tripId: string,
  input: CreateChecklistItemsInput,
): Promise<ChecklistItemDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    await transaction.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
    const [existing, memberIds] = await Promise.all([
      transaction.tripChecklistItem.findMany({ where: { tripId }, select: { text: true } }),
      memberIdsOf(transaction, tripId),
    ]);
    const texts = newChecklistTexts(
      existing.map((row) => row.text),
      input.texts,
    );
    if (existing.length + texts.length > CHECKLIST_MAX_ITEMS) {
      throw new AppError(CHECKLIST_ERRORS.CHECKLIST_FULL);
    }
    // The list is ordered by createdAt; a database default would give every row the same time.
    const base = Date.now();
    const rows = [];
    for (const [index, value] of texts.entries()) {
      rows.push(
        await transaction.tripChecklistItem.create({
          data: { tripId, text: value, createdBy: userId, createdAt: new Date(base + index) },
          select: itemSelect,
        }),
      );
    }
    return rows.map((row) => toDto(row, memberIds));
  });
}

/** Tìm một việc của chuyến đi hoặc báo không tìm thấy. */
async function findItem(transaction: Prisma.TransactionClient, tripId: string, itemId: string) {
  const row = await transaction.tripChecklistItem.findFirst({
    where: { id: itemId, tripId },
    select: itemSelect,
  });
  if (!row) throw new AppError(CHECKLIST_ERRORS.CHECKLIST_ITEM_NOT_FOUND);
  return row;
}

/** Sửa, đánh dấu xong hoặc giao một việc. */
export async function updateChecklistItem(
  userId: string,
  tripId: string,
  itemId: string,
  input: UpdateChecklistItemInput,
): Promise<ChecklistItemDto> {
  return prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const [current, memberIds] = await Promise.all([
      findItem(transaction, tripId, itemId),
      memberIdsOf(transaction, tripId),
    ]);
    if (
      input.text !== undefined &&
      input.text !== current.text &&
      current.createdBy !== userId &&
      membership.role !== TripRole.OWNER
    ) {
      throw new AppError(CHECKLIST_ERRORS.NOT_RESOURCE_OWNER);
    }
    assertAssignee(input.assigneeId, memberIds);
    const row = await transaction.tripChecklistItem.update({
      where: { id: current.id },
      data: {
        ...(input.text !== undefined ? { text: input.text } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(input.done !== undefined
          ? { doneAt: input.done ? (current.doneAt ?? new Date()) : null }
          : {}),
      },
      select: itemSelect,
    });
    // Only a new assignee hears about it; ticking or renaming the item says nothing.
    if (input.assigneeId && input.assigneeId !== current.assigneeId)
      await notifyAssignee(transaction, userId, tripId, row);
    return toDto(row, memberIds);
  });
}

/** Xoá một việc khỏi danh sách chuẩn bị. */
export async function deleteChecklistItem(
  userId: string,
  tripId: string,
  itemId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const current = await findItem(transaction, tripId, itemId);
    if (current.createdBy !== userId && membership.role !== TripRole.OWNER) {
      throw new AppError(CHECKLIST_ERRORS.NOT_RESOURCE_OWNER);
    }
    await transaction.tripChecklistItem.delete({ where: { id: current.id } });
  });
}
