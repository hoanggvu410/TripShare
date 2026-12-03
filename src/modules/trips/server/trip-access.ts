import "server-only";

import { Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import { AppError } from "@/shared/http/errors";

// Moved from trip-service.ts (Wave D) so trip-photo-service shares the same checks. Not exported
// from the module barrel (server.ts): other modules have their own rules.

/** Kiểm tra người thao tác đang hoạt động. */
export async function requireActiveActor(transaction: Prisma.TransactionClient, userId: string) {
  const user = await transaction.user.findUnique({
    where: { id: userId },
    select: { status: true },
  });
  if (!user)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
}

/** Kiểm tra là thành viên (hoặc chủ) của chuyến đi. */
export async function requireMembership(
  transaction: Prisma.TransactionClient,
  userId: string,
  tripId: string,
  ownerOnly = false,
) {
  await requireActiveActor(transaction, userId);
  const membership = await transaction.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true },
  });
  if (!membership) {
    const exists = await transaction.trip.count({ where: { id: tripId } });
    if (!exists)
      throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  }
  if (ownerOnly && membership.role !== TripRole.OWNER) {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Trip owner access is required.",
      status: 403,
    });
  }
  return membership;
}
