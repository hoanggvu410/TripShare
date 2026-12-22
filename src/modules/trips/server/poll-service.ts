// Plan 41 L4: polls inside a trip. Every member may start one and vote; the person who started it
// or the OWNER closes, reopens or deletes it. Only votes of current members are counted.
import "server-only";

import { Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import { notificationSnippet } from "@/modules/identity/domain/notification";
import { activitySnippet } from "@/modules/trips/domain/activity";
import { notify } from "@/modules/identity/server";
import {
  POLL_ERRORS,
  POLL_MAX_PER_TRIP,
  type CreatePollInput,
  type PollDto,
  validPollChoice,
} from "@/modules/trips/domain/poll";
import { requireMembership } from "@/modules/trips/server/trip-access";
import { recordTripActivity } from "@/modules/trips/server/activity-service";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const pollSelect = {
  id: true,
  question: true,
  multiple: true,
  closedAt: true,
  createdBy: true,
  createdAt: true,
  options: {
    select: { id: true, label: true, votes: { select: { userId: true } } },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.TripPollSelect;

type PollRow = Prisma.TripPollGetPayload<{ select: typeof pollSelect }>;

/** Đổi bản ghi thành DTO; chỉ đếm phiếu của thành viên hiện tại. */
function toDto(row: PollRow, viewerId: string, memberIds: ReadonlySet<string>): PollDto {
  const options = row.options.map((option) => ({
    id: option.id,
    label: option.label,
    voterIds: option.votes.map((vote) => vote.userId).filter((userId) => memberIds.has(userId)),
  }));
  return {
    id: row.id,
    question: row.question,
    multiple: row.multiple,
    closed: row.closedAt !== null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    options,
    myOptionIds: options
      .filter((option) => option.voterIds.includes(viewerId))
      .map((option) => option.id),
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

/** Tìm một bình chọn của chuyến đi hoặc báo không tìm thấy. */
async function findPoll(transaction: Prisma.TransactionClient, tripId: string, pollId: string) {
  const row = await transaction.tripPoll.findFirst({
    where: { id: pollId, tripId },
    select: pollSelect,
  });
  if (!row) throw new AppError(POLL_ERRORS.POLL_NOT_FOUND);
  return row;
}

/** Lấy các bình chọn của chuyến đi, mới nhất trước. */
export async function listPolls(userId: string, tripId: string): Promise<PollDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    const [rows, memberIds] = await Promise.all([
      transaction.tripPoll.findMany({
        where: { tripId },
        select: pollSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      memberIdsOf(transaction, tripId),
    ]);
    return rows.map((row) => toDto(row, userId, memberIds));
  });
}

/** Tạo bình chọn mới và báo cho các thành viên khác. */
export async function createPoll(
  userId: string,
  tripId: string,
  input: CreatePollInput,
): Promise<PollDto> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    // Serializes concurrent creates so the cap holds.
    await transaction.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
    if ((await transaction.tripPoll.count({ where: { tripId } })) >= POLL_MAX_PER_TRIP) {
      throw new AppError(POLL_ERRORS.POLLS_FULL);
    }
    const created = await transaction.tripPoll.create({
      data: {
        tripId,
        question: input.question,
        multiple: input.multiple,
        createdBy: userId,
        options: {
          create: input.options.map((label, position) => ({ label, position })),
        },
      },
      select: pollSelect,
    });
    const others = await transaction.tripMember.findMany({
      where: { tripId, userId: { not: userId }, user: { status: UserStatus.ACTIVE } },
      select: { userId: true },
    });
    await notify(
      transaction,
      others.map((member) => ({
        userId: member.userId,
        type: "POLL_CREATED" as const,
        tripId,
        actorId: userId,
        data: { pollId: created.id, question: notificationSnippet(created.question) },
      })),
    );
    await recordTripActivity(transaction, {
      tripId,
      actorId: userId,
      type: "POLL_CREATED",
      data: { pollId: created.id, question: activitySnippet(created.question) },
    });
    return toDto(created, userId, await memberIdsOf(transaction, tripId));
  });
}

/** Thay toàn bộ lựa chọn của người xem trong một bình chọn ([] là rút phiếu). */
export async function votePoll(
  userId: string,
  tripId: string,
  pollId: string,
  optionIds: string[],
): Promise<PollDto> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    // Locks the poll row so a close and a vote, or two votes of one person, do not interleave.
    const locked = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "TripPoll" WHERE "id" = ${pollId} AND "tripId" = ${tripId} FOR UPDATE
    `;
    if (!locked.length) throw new AppError(POLL_ERRORS.POLL_NOT_FOUND);
    const current = await findPoll(transaction, tripId, pollId);
    if (current.closedAt) throw new AppError(POLL_ERRORS.POLL_CLOSED);
    const pollOptionIds = current.options.map((option) => option.id);
    if (!validPollChoice(optionIds, pollOptionIds, current.multiple)) {
      throw new AppError(POLL_ERRORS.INVALID_POLL_OPTION);
    }
    await transaction.tripPollVote.deleteMany({ where: { pollId, userId } });
    if (optionIds.length) {
      await transaction.tripPollVote.createMany({
        data: optionIds.map((optionId) => ({ optionId, userId, pollId })),
      });
    }
    const [row, memberIds] = await Promise.all([
      findPoll(transaction, tripId, pollId),
      memberIdsOf(transaction, tripId),
    ]);
    return toDto(row, userId, memberIds);
  });
}

/** Kiểm tra người thao tác là người tạo bình chọn hoặc chủ chuyến đi. */
function assertCanManage(row: PollRow, userId: string, role: TripRole) {
  if (row.createdBy !== userId && role !== TripRole.OWNER) {
    throw new AppError(POLL_ERRORS.NOT_POLL_OWNER);
  }
}

/** Đóng hoặc mở lại một bình chọn. */
export async function setPollClosed(
  userId: string,
  tripId: string,
  pollId: string,
  closed: boolean,
): Promise<PollDto> {
  return prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const current = await findPoll(transaction, tripId, pollId);
    assertCanManage(current, userId, membership.role);
    const row = await transaction.tripPoll.update({
      where: { id: current.id },
      data: { closedAt: closed ? (current.closedAt ?? new Date()) : null },
      select: pollSelect,
    });
    return toDto(row, userId, await memberIdsOf(transaction, tripId));
  });
}

/** Xóa một bình chọn cùng các phiếu của nó. */
export async function deletePoll(userId: string, tripId: string, pollId: string): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const current = await findPoll(transaction, tripId, pollId);
    assertCanManage(current, userId, membership.role);
    await transaction.tripPoll.delete({ where: { id: current.id } });
  });
}
