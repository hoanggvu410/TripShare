import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { CommentDto } from "@/modules/planning/domain/dto";
import { canDeleteComment } from "@/modules/planning/domain/permissions";
import type { CreateCommentInput } from "@/modules/planning/domain/validation";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";

const commentProjection = {
  id: true,
  placeId: true,
  userId: true,
  content: true,
  rating: true,
  createdAt: true,
  user: { select: { name: true, image: true } },
} satisfies Prisma.CommentSelect;

type ProjectedComment = Prisma.CommentGetPayload<{ select: typeof commentProjection }>;

/** Đổi dòng bình luận thành dữ liệu trả về. */
function commentDto({ user, ...comment }: ProjectedComment): CommentDto {
  return {
    ...comment,
    createdAt: comment.createdAt.toISOString(),
    author: { userId: comment.userId, name: user.name, image: user.image },
  };
}

/** Kiểm tra địa điểm tồn tại trong chuyến đi. */
async function requirePlace(
  transaction: Prisma.TransactionClient,
  tripId: string,
  placeId: string,
) {
  if (!(await transaction.place.count({ where: { id: placeId, tripId, archivedAt: null } }))) {
    throw new AppError({ code: "PLACE_NOT_FOUND", message: "Place was not found.", status: 404 });
  }
}

/** Lấy bình luận của một địa điểm. */
export async function listComments(
  userId: string,
  tripId: string,
  placeId: string,
): Promise<CommentDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    await requirePlace(transaction, tripId, placeId);
    const comments = await transaction.comment.findMany({
      where: { placeId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: commentProjection,
    });
    return comments.map(commentDto);
  });
}

/** Thêm bình luận cho địa điểm. */
export async function createComment(
  userId: string,
  tripId: string,
  placeId: string,
  input: CreateCommentInput,
): Promise<CommentDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    await requirePlace(transaction, tripId, placeId);
    const comment = await transaction.comment.create({
      data: { placeId, userId, content: input.content, rating: input.rating ?? null },
      select: commentProjection,
    });
    return commentDto(comment);
  });
}

/** Xóa bình luận của chính mình. */
export async function deleteComment(
  userId: string,
  tripId: string,
  placeId: string,
  commentId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    await requirePlace(transaction, tripId, placeId);
    const comment = await transaction.comment.findFirst({
      where: { id: commentId, placeId },
      select: { id: true, userId: true },
    });
    if (!comment) {
      throw new AppError({
        code: "COMMENT_NOT_FOUND",
        message: "Comment was not found.",
        status: 404,
      });
    }
    if (!canDeleteComment(userId, comment.userId)) {
      throw new AppError({
        code: "FORBIDDEN",
        message: "Only the comment author can delete this comment.",
        status: 403,
      });
    }
    await transaction.comment.delete({ where: { id: comment.id } });
  });
}
