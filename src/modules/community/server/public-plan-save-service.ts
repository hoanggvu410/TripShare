// Plan 41 L12: public plans a person keeps to use later. Unlike likes, a save is private: there is
// no counter and nobody else sees the list.
import "server-only";

import { PublicPlanStatus, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

export interface PublicPlanSaveDto {
  saved: boolean;
}

export interface SavedPublicPlanDto {
  id: string;
  title: string;
  destination: string;
  durationDays: number;
  coverKey: string | null;
  authorName: string;
  savedAt: string;
}

/** Kiểm tra tài khoản đang hoạt động. */
async function requireActive(userId: string) {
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
}

/** Người dùng đã lưu plan này chưa. */
export async function getPublicPlanSave(
  userId: string,
  publicPlanId: string,
): Promise<PublicPlanSaveDto> {
  const row = await prisma.publicPlanSave.findUnique({
    where: { publicPlanId_userId: { publicPlanId, userId } },
    select: { userId: true },
  });
  return { saved: row !== null };
}

/** Lưu hoặc bỏ lưu một plan công khai. Lưu chỉ được với plan đang công khai; bỏ lưu luôn được. */
export async function setPublicPlanSave(
  userId: string,
  publicPlanId: string,
  saved: boolean,
): Promise<PublicPlanSaveDto> {
  await requireActive(userId);
  if (!saved) {
    await prisma.publicPlanSave.deleteMany({ where: { publicPlanId, userId } });
    return { saved: false };
  }
  const plan = await prisma.publicPlan.findFirst({
    where: { id: publicPlanId, status: PublicPlanStatus.PUBLISHED },
    select: { id: true },
  });
  if (!plan) {
    throw new AppError({
      code: "PUBLIC_PLAN_NOT_FOUND",
      message: "Public plan was not found.",
      status: 404,
    });
  }
  await prisma.publicPlanSave.upsert({
    where: { publicPlanId_userId: { publicPlanId, userId } },
    create: { publicPlanId, userId },
    update: {},
  });
  return { saved: true };
}

/** Các plan công khai người dùng đã lưu, mới lưu nhất trước; plan đã ẩn không hiện. */
export async function listSavedPublicPlans(userId: string): Promise<SavedPublicPlanDto[]> {
  const rows = await prisma.publicPlanSave.findMany({
    where: { userId, publicPlan: { status: PublicPlanStatus.PUBLISHED } },
    orderBy: [{ createdAt: "desc" }, { publicPlanId: "asc" }],
    take: 100,
    select: {
      createdAt: true,
      publicPlan: {
        select: {
          id: true,
          title: true,
          destination: true,
          durationDays: true,
          coverKey: true,
          authorNameSnapshot: true,
        },
      },
    },
  });
  return rows.map(({ createdAt, publicPlan }) => ({
    id: publicPlan.id,
    title: publicPlan.title,
    destination: publicPlan.destination,
    durationDays: publicPlan.durationDays,
    coverKey: publicPlan.coverKey,
    authorName: publicPlan.authorNameSnapshot,
    savedAt: createdAt.toISOString(),
  }));
}
