import "server-only";

import { Prisma, UserStatus } from "@/generated/prisma/client";
import type { SettlementDto, SettlementPaymentDto } from "@/modules/expenses/domain/dto";
import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import {
  calculateSettlement,
  countBaselineObligations,
} from "@/modules/expenses/domain/settlement";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const paymentSelect = {
  id: true,
  fromUserId: true,
  toUserId: true,
  amount: true,
  originalAmount: true,
  originalCurrency: true,
  createdBy: true,
  createdAt: true,
} satisfies Prisma.SettlementPaymentSelect;
type PaymentRow = Prisma.SettlementPaymentGetPayload<{ select: typeof paymentSelect }>;

/** Bỏ số 0 thừa sau dấu phẩy của một số thập phân ("40.5000" thành "40.5"). */
function plainDecimal(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

/** Đổi dòng thanh toán thành dữ liệu trả về. */
export function toSettlementPaymentDto(
  payment: PaymentRow,
  currency: string,
): SettlementPaymentDto {
  return {
    id: payment.id,
    fromUserId: payment.fromUserId,
    toUserId: payment.toUserId,
    amount: minorUnitsToDecimalString(
      decimalToMinorUnits(payment.amount.toString(), currency),
      currency,
    ),
    original:
      payment.originalAmount !== null && payment.originalCurrency !== null
        ? {
            amount: plainDecimal(payment.originalAmount.toString()),
            currency: payment.originalCurrency,
          }
        : null,
    createdBy: payment.createdBy,
    createdAt: payment.createdAt.toISOString(),
  };
}

/**
 * Reads members, Expenses and SettlementPayments of one Trip and computes the settlement DTO.
 * Callers own authorization, the transaction and its isolation/locking.
 */
/** Đọc dữ liệu và tính quyết toán của chuyến đi. */
export async function readTripSettlement(
  transaction: Prisma.TransactionClient,
  tripId: string,
  currency: string,
): Promise<SettlementDto> {
  currencyPrecision(currency);
  const [members, expenseRows, payments] = await Promise.all([
    transaction.tripMember.findMany({ where: { tripId }, select: { userId: true } }),
    transaction.expense.findMany({
      where: { tripId },
      select: {
        paidBy: true,
        amount: true,
        splits: { select: { userId: true, amount: true } },
      },
    }),
    transaction.settlementPayment.findMany({
      where: { tripId },
      select: paymentSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ]);
  const memberIds = members.map((member) => member.userId);
  const expenses = expenseRows.map((expense) => ({
    paidBy: expense.paidBy,
    amount: expense.amount.toString(),
    splits: expense.splits.map((split) => ({
      userId: split.userId,
      amount: split.amount.toString(),
    })),
  }));
  const settlement = calculateSettlement(
    currency,
    memberIds,
    expenses,
    payments.map((payment) => ({
      id: payment.id,
      fromUserId: payment.fromUserId,
      toUserId: payment.toUserId,
      amount: payment.amount.toString(),
      createdAt: payment.createdAt.toISOString(),
    })),
  );
  return {
    ...settlement,
    payments: payments.map((payment) => toSettlementPaymentDto(payment, currency)),
    reduction: {
      directCount: countBaselineObligations(expenses),
      simplifiedCount: calculateSettlement(currency, memberIds, expenses).transfers.length,
    },
  };
}

/** Structurally equal to `MemberBalance` in `trips/server/member-service.ts` (plan 37 §4.1). */
export interface MemberBalance {
  /** Signed decimal, never zero: > 0 the member is owed, < 0 the member owes. */
  balance: string;
  currency: string;
}

/**
 * One member's live balance (Expenses plus SettlementPayments, the same sums as
 * `calculateSettlement`) for the departure warning (plan 37 H-D2). Plain reads, no row locks: the
 * warning informs, it is not an invariant. Unsupported Trip currency or a zero balance → null.
 */
/** Lấy số dư của một thành viên. */
export async function readMemberBalance(
  transaction: Prisma.TransactionClient,
  tripId: string,
  userId: string,
): Promise<MemberBalance | null> {
  const trip = await transaction.trip.findUnique({
    where: { id: tripId },
    select: { currency: true },
  });
  if (!trip) return null;
  const { currency } = trip;
  try {
    currencyPrecision(currency);
  } catch {
    return null;
  }
  const [paid, splits, sent, received] = await Promise.all([
    transaction.expense.findMany({ where: { tripId, paidBy: userId }, select: { amount: true } }),
    transaction.expenseSplit.findMany({
      where: { userId, expense: { tripId } },
      select: { amount: true },
    }),
    transaction.settlementPayment.findMany({
      where: { tripId, fromUserId: userId },
      select: { amount: true },
    }),
    transaction.settlementPayment.findMany({
      where: { tripId, toUserId: userId },
      select: { amount: true },
    }),
  ]);
  /** Cộng tổng các số tiền. */
  const sum = (rows: Array<{ amount: Prisma.Decimal }>, allowZero = false) =>
    rows.reduce(
      (total, row) => total + decimalToMinorUnits(row.amount.toString(), currency, { allowZero }),
      0n,
    );
  const balance = sum(paid) - sum(splits, true) + sum(sent) - sum(received);
  if (balance === 0n) return null;
  return { balance: minorUnitsToDecimalString(balance, currency), currency };
}

/** Lấy bảng quyết toán của chuyến đi. */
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
      return readTripSettlement(transaction, tripId, trip.currency);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
