import "server-only";

import { type PlanMode, type Prisma, type TripRole, UserStatus } from "@/generated/prisma/client";
import { canWritePlan } from "@/modules/planning/domain/permissions";
import { AppError } from "@/shared/http/errors";

export interface PlanAccess {
  role: TripRole;
  planMode: PlanMode;
}

/** Kiểm tra quyền xem hoặc sửa lịch trình. */
export async function requirePlanAccess(
  transaction: Prisma.TransactionClient,
  userId: string,
  tripId: string,
  write = false,
): Promise<PlanAccess> {
  const user = await transaction.user.findUnique({
    where: { id: userId },
    select: { status: true },
  });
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

  const membership = await transaction.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true, trip: { select: { planMode: true } } },
  });
  if (!membership) {
    if (!(await transaction.trip.count({ where: { id: tripId } }))) {
      throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
    }
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  }

  if (write && !canWritePlan(membership.role, membership.trip.planMode)) {
    throw new AppError({
      code: "PLAN_READ_ONLY",
      message: "This Plan is read-only for Trip members.",
      status: 403,
    });
  }
  return { role: membership.role, planMode: membership.trip.planMode };
}
