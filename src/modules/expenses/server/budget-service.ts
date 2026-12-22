import "server-only";

import { type Prisma, TripRole } from "@/generated/prisma/client";
import { lockActiveActor, lockTrip } from "@/modules/expenses/server/expense-locks";
import {
  decimalToMinorUnits,
  minorUnitsToDecimal,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import type { TripBudgetDto } from "@/modules/expenses/domain/spending-insights";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Khóa dòng thành viên và trả về vai trò, báo 403 nếu không phải thành viên. */
async function memberRole(
  transaction: Prisma.TransactionClient,
  userId: string,
  tripId: string,
): Promise<TripRole> {
  const rows = await transaction.$queryRaw<Array<{ role: TripRole }>>`
    SELECT "role" FROM "TripMember"
    WHERE "tripId" = ${tripId} AND "userId" = ${userId} FOR SHARE
  `;
  if (!rows.length)
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  return rows[0].role;
}

/** Đổi giá trị ngân sách trong DB thành DTO theo tiền tệ của chuyến đi. */
function toBudgetDto(amount: Prisma.Decimal | null, currency: string): TripBudgetDto {
  if (amount === null) return { amount: null };
  return {
    amount: minorUnitsToDecimalString(
      decimalToMinorUnits(amount.toFixed(), currency, { allowZero: true }),
      currency,
    ),
  };
}

/** Plan 41 L1: any member reads the trip budget. */
/** Lấy ngân sách của chuyến đi. */
export async function getTripBudget(userId: string, tripId: string): Promise<TripBudgetDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    await memberRole(transaction, userId, tripId);
    const trip = await transaction.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { budgetAmount: true, currency: true },
    });
    return toBudgetDto(trip.budgetAmount, trip.currency);
  });
}

/** Plan 41 L1: only the OWNER sets or clears it, like the other trip settings. */
/** Đặt hoặc xóa ngân sách của chuyến đi (chỉ chủ chuyến đi). */
export async function setTripBudget(
  userId: string,
  tripId: string,
  amount: string | null,
): Promise<TripBudgetDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    const role = await memberRole(transaction, userId, tripId);
    if (role !== TripRole.OWNER)
      throw new AppError({
        code: "FORBIDDEN",
        message: "Only the trip owner can change the budget.",
        status: 403,
      });
    const value =
      amount === null ? null : minorUnitsToDecimal(decimalToMinorUnits(amount, currency), currency);
    const trip = await transaction.trip.update({
      where: { id: tripId },
      data: { budgetAmount: value },
      select: { budgetAmount: true, currency: true },
    });
    return toBudgetDto(trip.budgetAmount, trip.currency);
  });
}
