// Plan 41 L11: "more from this author" on a public plan page. The author is found through the
// plan, so no user id is ever sent to the browser (comments use a hash for the same reason).
import "server-only";

import { PublicPlanStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";

export const MORE_BY_AUTHOR_LIMIT = 6;

export interface AuthorPlanDto {
  id: string;
  title: string;
  destination: string;
  durationDays: number;
}

/** Các plan công khai khác của cùng tác giả, mới nhất trước. */
export async function listMorePlansByAuthor(
  publicPlanId: string,
  limit = MORE_BY_AUTHOR_LIMIT,
): Promise<AuthorPlanDto[]> {
  const plan = await prisma.publicPlan.findUnique({
    where: { id: publicPlanId },
    select: { authorId: true },
  });
  if (!plan) return [];
  return prisma.publicPlan.findMany({
    where: {
      authorId: plan.authorId,
      status: PublicPlanStatus.PUBLISHED,
      id: { not: publicPlanId },
      author: { status: { not: "BANNED" } },
    },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: limit,
    select: { id: true, title: true, destination: true, durationDays: true },
  });
}
