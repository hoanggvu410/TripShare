// Plan 41 L14: a signed-in person reports a public plan or a comment on it. Reporting twice keeps
// the first report. Nobody can report their own plan or comment.
import "server-only";

import { Prisma, PublicPlanStatus, UserStatus } from "@/generated/prisma/client";
import type { CreateReportInput, ReportDto } from "@/modules/community/domain/report";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Tạo lỗi không tìm thấy nội dung để báo cáo. */
function notFound(code: "PUBLIC_PLAN_NOT_FOUND" | "COMMENT_NOT_FOUND"): AppError {
  return new AppError({
    code,
    message: code === "COMMENT_NOT_FOUND" ? "Comment was not found." : "Public plan was not found.",
    status: 404,
  });
}

/** Ghi một báo cáo về plan công khai hoặc một bình luận của nó. */
export async function reportContent(
  userId: string,
  publicPlanId: string,
  input: CreateReportInput,
): Promise<ReportDto> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  if (!user) {
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  }
  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
  const plan = await prisma.publicPlan.findFirst({
    where: { id: publicPlanId, status: PublicPlanStatus.PUBLISHED },
    select: { authorId: true },
  });
  if (!plan) throw notFound("PUBLIC_PLAN_NOT_FOUND");

  let ownerId = plan.authorId;
  if (input.commentId) {
    const comment = await prisma.publicPlanComment.findFirst({
      where: { id: input.commentId, publicPlanId, deletedAt: null },
      select: { authorId: true },
    });
    if (!comment) throw notFound("COMMENT_NOT_FOUND");
    ownerId = comment.authorId;
  }
  if (ownerId === userId) {
    throw new AppError({
      code: "CANNOT_REPORT_OWN",
      message: "You cannot report your own content.",
      status: 409,
    });
  }
  try {
    await prisma.contentReport.create({
      data: {
        reporterId: userId,
        publicPlanId,
        commentId: input.commentId ?? null,
        targetKey: input.commentId ?? "PLAN",
        reason: input.reason,
        note: input.note ?? null,
      },
    });
  } catch (error) {
    // Already reported: the first report stands.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
      throw error;
    }
  }
  return { reported: true };
}
