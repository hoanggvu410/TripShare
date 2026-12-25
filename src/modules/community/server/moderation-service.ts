// Plan 41 L14b, L21: admins review reports of public plans, their photos and comments. Reports are grouped by target;
// closing a group dismisses it or removes the content (unpublish the plan, block the photo, hide the comment).
// L14c: a removed plan stays blocked from publishing until an admin reinstates it.
import "server-only";

import { Prisma, PublicPlanStatus } from "@/generated/prisma/client";
import {
  REPORT_QUEUE_NOTES,
  type ReportQueueDto,
  type ReportQueueItemDto,
  type ReportQueueStatus,
  type ReportResolution,
  type ResolveReportsInput,
} from "@/modules/community/domain/moderation";
import { REPORT_REASONS, type ReportReason } from "@/modules/community/domain/report";
import { notificationSnippet } from "@/modules/identity/domain/notification";
import { notify, requireAdmin } from "@/modules/identity/server";
import { blockPublicPhoto } from "@/modules/trips/server";
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Most reports read for one page of the queue. */
const QUEUE_REPORT_LIMIT = 500;

const reportSelect = {
  publicPlanId: true,
  commentId: true,
  photoId: true,
  targetKey: true,
  reason: true,
  note: true,
  createdAt: true,
  resolvedAt: true,
  resolution: true,
  publicPlan: { select: { title: true, status: true, authorNameSnapshot: true, removedAt: true } },
} satisfies Prisma.ContentReportSelect;

type ReportRow = Prisma.ContentReportGetPayload<{ select: typeof reportSelect }>;

/** Kiểm tra chuỗi lý do có nằm trong danh sách lý do báo cáo. */
function isReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value);
}

/** Gom các báo cáo cùng một nội dung thành một dòng của hàng đợi. */
function groupReports(
  rows: ReportRow[],
  comments: Map<string, { content: string; authorName: string; deleted: boolean }>,
  photos: Map<string, { url: string; hidden: boolean }>,
): ReportQueueItemDto[] {
  const groups = new Map<string, ReportRow[]>();
  for (const row of rows) {
    const key = `${row.publicPlanId}:${row.targetKey}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const items: ReportQueueItemDto[] = [];
  for (const group of groups.values()) {
    const newestFirst = [...group].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const first = newestFirst[newestFirst.length - 1];
    const last = newestFirst[0];
    const reasons: ReportQueueItemDto["reasons"] = {};
    for (const row of group)
      if (isReason(row.reason)) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1;
    const resolved = newestFirst.find((row) => row.resolvedAt && row.resolution);
    const comment = last.commentId ? comments.get(last.commentId) : undefined;
    const photo = last.photoId ? photos.get(last.photoId) : undefined;
    items.push({
      publicPlanId: last.publicPlanId,
      planTitle: last.publicPlan.title,
      planStatus: last.publicPlan.status,
      planRemoved: last.publicPlan.removedAt !== null,
      planAuthorName: last.publicPlan.authorNameSnapshot,
      comment: last.commentId
        ? {
            id: last.commentId,
            content: comment?.content ?? "",
            authorName: comment?.authorName ?? "",
            deleted: comment?.deleted ?? true,
          }
        : null,
      photo: last.photoId
        ? { id: last.photoId, url: photo?.url ?? null, hidden: photo?.hidden ?? true }
        : null,
      reportCount: group.length,
      reasons,
      notes: newestFirst
        .map((row) => row.note)
        .filter((note): note is string => Boolean(note))
        .slice(0, REPORT_QUEUE_NOTES),
      firstReportedAt: first.createdAt.toISOString(),
      lastReportedAt: last.createdAt.toISOString(),
      resolution:
        resolved?.resolvedAt && resolved.resolution
          ? {
              action: resolved.resolution as ReportResolution,
              resolvedAt: resolved.resolvedAt.toISOString(),
            }
          : null,
    });
  }
  return items;
}

/** Hàng đợi báo cáo cho quản trị viên: đang mở (nhiều báo cáo nhất trước) hoặc đã xử lý gần đây. */
export async function listReportQueue(
  adminId: string,
  status: ReportQueueStatus,
): Promise<ReportQueueDto> {
  await requireAdmin(adminId);
  const rows = await prisma.contentReport.findMany({
    where: { resolvedAt: status === "open" ? null : { not: null } },
    select: reportSelect,
    orderBy: status === "open" ? [{ createdAt: "desc" }] : [{ resolvedAt: "desc" }],
    take: QUEUE_REPORT_LIMIT,
  });
  const commentIds = [...new Set(rows.flatMap((row) => (row.commentId ? [row.commentId] : [])))];
  const commentRows = commentIds.length
    ? await prisma.publicPlanComment.findMany({
        where: { id: { in: commentIds } },
        select: { id: true, content: true, deletedAt: true, author: { select: { name: true } } },
      })
    : [];
  const comments = new Map(
    commentRows.map((comment) => [
      comment.id,
      {
        content: comment.content,
        authorName: comment.author.name ?? "",
        deleted: comment.deletedAt !== null,
      },
    ]),
  );
  const photoIds = [...new Set(rows.flatMap((row) => (row.photoId ? [row.photoId] : [])))];
  const photoRows = photoIds.length
    ? await prisma.tripPhoto.findMany({
        where: { id: { in: photoIds } },
        select: { id: true, url: true, publishedPosition: true },
      })
    : [];
  const photos = new Map(
    photoRows.map((photo) => [
      photo.id,
      { url: photo.url, hidden: photo.publishedPosition === null },
    ]),
  );
  const items = groupReports(rows, comments, photos);
  items.sort((a, b) =>
    status === "open"
      ? b.reportCount - a.reportCount || b.lastReportedAt.localeCompare(a.lastReportedAt)
      : (b.resolution?.resolvedAt ?? "").localeCompare(a.resolution?.resolvedAt ?? ""),
  );
  return { status, items };
}

/**
 * Đóng các báo cáo đang mở của một nội dung. REMOVE gỡ plan (và đóng mọi báo cáo của plan đó,
 * kể cả về ảnh và bình luận), chặn công khai ảnh hoặc ẩn bình luận; DISMISS giữ nguyên nội dung.
 */
export async function resolveReports(adminId: string, input: ResolveReportsInput): Promise<void> {
  await requireAdmin(adminId);
  const remove = input.action === "REMOVE";
  const resolution: ReportResolution = remove ? "REMOVED" : "DISMISSED";
  const changedPage = await prisma.$transaction(async (transaction) => {
    const target = {
      publicPlanId: input.publicPlanId,
      targetKey: input.commentId ?? input.photoId ?? "PLAN",
    };
    const open = await transaction.contentReport.count({ where: { ...target, resolvedAt: null } });
    if (!open) {
      throw new AppError({
        code: "REPORT_NOT_FOUND",
        message: "There is no open report for this content.",
        status: 404,
      });
    }
    let changed = false;
    if (remove && input.commentId) {
      const hidden = await transaction.publicPlanComment.updateMany({
        where: { id: input.commentId, publicPlanId: input.publicPlanId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      changed = hidden.count > 0;
    } else if (remove && input.photoId) {
      const plan = await transaction.publicPlan.findUnique({
        where: { id: input.publicPlanId },
        select: { sourceTripId: true },
      });
      if (plan?.sourceTripId) {
        changed = await blockPublicPhoto(transaction, plan.sourceTripId, input.photoId);
      }
    } else if (remove) {
      // L14c: also when the author had already unpublished it, so it cannot simply come back.
      const [plan] = await transaction.publicPlan.updateManyAndReturn({
        where: { id: input.publicPlanId, removedAt: null },
        data: { status: PublicPlanStatus.UNPUBLISHED, removedAt: new Date(), removedBy: adminId },
        select: { id: true, title: true, authorId: true, sourceTripId: true },
      });
      if (plan) {
        changed = true;
        await notify(transaction, [
          {
            userId: plan.authorId,
            type: "PUBLIC_PLAN_REMOVED",
            tripId: plan.sourceTripId,
            data: { publicPlanId: plan.id, planTitle: notificationSnippet(plan.title) },
          },
        ]);
      }
    }
    await transaction.contentReport.updateMany({
      where:
        remove && !input.commentId && !input.photoId
          ? { publicPlanId: input.publicPlanId, resolvedAt: null }
          : { ...target, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedBy: adminId, resolution },
    });
    return changed;
  });
  // Plan 36 G-D6: the static plan page must stop showing the plan or the comment at once.
  if (changedPage) revalidatePublicPlanPage(input.publicPlanId);
}

/** Cho phép tác giả xuất bản lại một plan đã bị gỡ (plan vẫn ẩn cho tới khi tác giả tự đăng lại). */
export async function reinstatePublicPlan(adminId: string, publicPlanId: string): Promise<void> {
  await requireAdmin(adminId);
  const cleared = await prisma.publicPlan.updateMany({
    where: { id: publicPlanId, removedAt: { not: null } },
    data: { removedAt: null, removedBy: null },
  });
  if (!cleared.count) {
    throw new AppError({
      code: "PLAN_NOT_REMOVED",
      message: "This plan is not removed.",
      status: 409,
    });
  }
}
