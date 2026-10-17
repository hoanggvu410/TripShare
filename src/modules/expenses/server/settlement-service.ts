import "server-only";

import { Prisma, UserStatus } from "@/generated/prisma/client";
import type { SettlementDto } from "@/modules/expenses/domain/dto";
import { currencyPrecision } from "@/modules/expenses/domain/money";
import { calculateSettlement } from "@/modules/expenses/domain/settlement";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

export async function getSettlement(userId: string, tripId: string): Promise<SettlementDto> {
  return prisma.$transaction(
    async (transaction) => {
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
      if (user.status !== UserStatus.ACTIVE)
        throw new AppError({
          code: "ACCOUNT_DISABLED",
          message: "This account is not active.",
          status: 403,
        });
      const trip = await transaction.trip.findUnique({
        where: { id: tripId },
        select: { currency: true },
      });
      if (!trip)
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      const membership = await transaction.tripMember.findUnique({
        where: { tripId_userId: { tripId, userId } },
        select: { userId: true },
      });
      if (!membership)
        throw new AppError({
          code: "FORBIDDEN",
          message: "You do not have access to this trip.",
          status: 403,
        });
      currencyPrecision(trip.currency);
      const [members, expenses] = await Promise.all([
        transaction.tripMember.findMany({ where: { tripId }, select: { userId: true } }),
        transaction.expense.findMany({
          where: { tripId },
          select: {
            paidBy: true,
            amount: true,
            splits: { select: { userId: true, amount: true } },
          },
        }),
      ]);
      return calculateSettlement(
        trip.currency,
        members.map((member) => member.userId),
        expenses.map((expense) => ({
          paidBy: expense.paidBy,
          amount: expense.amount.toString(),
          splits: expense.splits.map((split) => ({
            userId: split.userId,
            amount: split.amount.toString(),
          })),
        })),
      );
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
