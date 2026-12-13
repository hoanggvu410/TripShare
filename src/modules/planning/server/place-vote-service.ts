import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import {
  placeVoteSummary,
  summarizePlaceVotes,
  type PlaceVoteSummary,
  type PlaceVotesDto,
} from "@/modules/planning/domain/place-vote";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

// Plan 40 K2: any member may vote, whatever the plan mode (a vote is an opinion, not an edit).
// Only votes of current members count; a person who left keeps no say.

/** Đọc phiếu bầu của các thành viên hiện tại cho những địa điểm còn dùng của chuyến đi. */
async function readVotes(transaction: Prisma.TransactionClient, tripId: string, placeId?: string) {
  return transaction.placeVote.findMany({
    where: {
      ...(placeId ? { placeId } : {}),
      place: { tripId, archivedAt: null },
      user: { tripMemberships: { some: { tripId } } },
    },
    orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
    select: { placeId: true, userId: true },
  });
}

/** Kiểm tra địa điểm thuộc chuyến đi và chưa bị lưu trữ. */
async function requireVotablePlace(
  transaction: Prisma.TransactionClient,
  tripId: string,
  placeId: string,
) {
  const place = await transaction.place.findFirst({
    where: { id: placeId, tripId, archivedAt: null },
    select: { id: true },
  });
  if (!place) {
    throw new AppError({ code: "PLACE_NOT_FOUND", message: "Place was not found.", status: 404 });
  }
}

/** Lấy phiếu bầu của mọi địa điểm trong chuyến đi. */
export async function listPlaceVotes(userId: string, tripId: string): Promise<PlaceVotesDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    return summarizePlaceVotes(await readVotes(transaction, tripId), userId);
  });
}

/** Bầu hoặc bỏ phiếu cho một địa điểm; gọi lại nhiều lần vẫn cho cùng kết quả. */
export async function setPlaceVote(
  userId: string,
  tripId: string,
  placeId: string,
  vote: boolean,
): Promise<PlaceVoteSummary> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    await requireVotablePlace(transaction, tripId, placeId);
    if (vote) {
      await transaction.placeVote.createMany({
        data: [{ placeId, userId }],
        skipDuplicates: true,
      });
    } else {
      await transaction.placeVote.deleteMany({ where: { placeId, userId } });
    }
    const votes = summarizePlaceVotes(await readVotes(transaction, tripId, placeId), userId);
    return placeVoteSummary(votes, placeId);
  });
}
