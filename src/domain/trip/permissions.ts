import type { TripRole } from "@/generated/prisma/client";

export type TripAction = "read" | "update" | "delete" | "invite" | "remove" | "leave";

export function canPerformTripAction(role: TripRole | null, action: TripAction): boolean {
  if (!role) return false;
  if (action === "read") return true;
  if (action === "leave") return role === "MEMBER";
  return role === "OWNER";
}
