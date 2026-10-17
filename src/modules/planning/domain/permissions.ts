import type { PlanMode, TripRole } from "@/generated/prisma/client";

export function canWritePlan(role: TripRole, planMode: PlanMode): boolean {
  return role === "OWNER" || planMode === "EDIT";
}

export function canCreateComment(role: TripRole | null): boolean {
  return role !== null;
}

export function canDeleteComment(actorId: string, authorId: string): boolean {
  return actorId === authorId;
}
