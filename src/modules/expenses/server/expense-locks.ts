import "server-only";

import { type Prisma, UserStatus } from "@/generated/prisma/client";
import { AppError } from "@/shared/http/errors";

// Lock order for every Expense and SettlementPayment write: lockActiveActor (User FOR SHARE), then
// lockTrip (Trip FOR UPDATE). The Trip row lock serializes accounting writes and currency changes.

/** Khóa chuyến đi khi ghi chi phí. */
export async function lockTrip(transaction: Prisma.TransactionClient, tripId: string) {
  const rows = await transaction.$queryRaw<Array<{ currency: string }>>`
    SELECT "currency" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  const trip = rows[0];
  if (!trip)
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  return trip.currency;
}

/** Khóa và kiểm tra người thao tác đang hoạt động. */
export async function lockActiveActor(transaction: Prisma.TransactionClient, actorId: string) {
  const users = await transaction.$queryRaw<Array<{ status: UserStatus }>>`
    SELECT "status" FROM "User" WHERE "id" = ${actorId} FOR SHARE
  `;
  if (!users.length)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  if (users[0].status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
}
