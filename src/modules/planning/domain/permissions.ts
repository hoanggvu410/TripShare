import type { PlanMode, TripRole } from "@/generated/prisma/client";

/** Kiểm tra được sửa lịch trình không. */
export function canWritePlan(role: TripRole, planMode: PlanMode): boolean {
  return role === "OWNER" || planMode === "EDIT";
}

/** Kiểm tra được bình luận không. */
export function canCreateComment(role: TripRole | null): boolean {
  return role !== null;
}

/** Chỉ tác giả được xóa bình luận. */
export function canDeleteComment(actorId: string, authorId: string): boolean {
  return actorId === authorId;
}
