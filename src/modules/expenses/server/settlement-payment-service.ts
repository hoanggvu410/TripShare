import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { SettlementPaymentDto } from "@/modules/expenses/domain/dto";
import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimal,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import { foreignAmountFits, type PaidIn } from "@/modules/expenses/domain/foreign-amount";
import type { CreateSettlementPaymentInput } from "@/modules/expenses/domain/validation";
import { lockActiveActor, lockTrip } from "@/modules/expenses/server/expense-locks";
import {
  readTripSettlement,
  toSettlementPaymentDto,
} from "@/modules/expenses/server/settlement-service";
import { notify } from "@/modules/identity/server";
import { recordTripActivity } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Kiểm tra người thao tác đang là thành viên. */
async function requireCurrentMember(
  transaction: Prisma.TransactionClient,
  actorId: string,
  tripId: string,
) {
  // Called after lockTrip: lock order User -> Trip -> TripMember, as requireMember in expense-service.
  const rows = await transaction.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM "TripMember"
    WHERE "tripId" = ${tripId} AND "userId" = ${actorId} FOR SHARE
  `;
  if (!rows.length)
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
}

/** Chỉ người trả hoặc người nhận được thao tác thanh toán. */
function requireParty(actorId: string, payment: { fromUserId: string; toUserId: string }) {
  if (actorId !== payment.fromUserId && actorId !== payment.toUserId)
    throw new AppError({
      code: "FORBIDDEN",
      message: "Only the payer or the receiver can mark this transfer.",
      status: 403,
    });
}

/** Báo lỗi số dư đã thay đổi, cần tải lại. */
function settlementChanged(): never {
  throw new AppError({
    code: "SETTLEMENT_CHANGED",
    message: "Balances changed. Reload the suggested transfers.",
    status: 409,
  });
}

/** Đổi số tiền thành đơn vị nhỏ nhất, sai thì trả null. */
function amountInMinorUnits(amount: string, currency: string): bigint | null {
  try {
    return decimalToMinorUnits(amount, currency);
  } catch (error) {
    if (error instanceof AppError && error.code === "INVALID_AMOUNT") return null;
    throw error;
  }
}

/** Cột tiền gốc của khoản trả bằng ngoại tệ; báo lỗi 422 khi sai. */
function originalColumns(original: PaidIn | null | undefined, currency: string) {
  if (!original) return { originalAmount: null, originalCurrency: null };
  if (original.currency === currency) {
    throw new AppError({
      code: "INVALID_ORIGINAL_CURRENCY",
      message: "The original currency must differ from the Trip currency.",
      status: 422,
    });
  }
  if (!foreignAmountFits(original.amount, original.currency)) {
    throw new AppError({
      code: "INVALID_AMOUNT",
      message: "Original amount is out of range.",
      status: 422,
    });
  }
  return {
    originalAmount: new Prisma.Decimal(original.amount),
    originalCurrency: original.currency,
  };
}

/**
 * Records one full suggested transfer as paid (FEAT-01 S2, S4). Lock order matches Expense writes:
 * User FOR SHARE, then Trip FOR UPDATE, so ticks, Expense writes and currency changes serialize.
 */
/** Ghi nhận một lần trả tiền. */
export async function createSettlementPayment(
  actorId: string,
  tripId: string,
  input: CreateSettlementPaymentInput,
): Promise<SettlementPaymentDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, actorId);
    const currency = await lockTrip(transaction, tripId);
    await requireCurrentMember(transaction, actorId, tripId);
    requireParty(actorId, input);
    currencyPrecision(currency);
    const original = originalColumns(input.original, currency);
    const amount = amountInMinorUnits(input.amount, currency);
    if (amount === null) settlementChanged();
    const { transfers } = await readTripSettlement(transaction, tripId, currency);
    const matches = transfers.some(
      (transfer) =>
        transfer.fromUserId === input.fromUserId &&
        transfer.toUserId === input.toUserId &&
        decimalToMinorUnits(transfer.amount, currency) === amount,
    );
    if (!matches) settlementChanged();
    const payment = await transaction.settlementPayment.create({
      data: {
        tripId,
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amount: minorUnitsToDecimal(amount, currency),
        ...original,
        createdBy: actorId,
      },
    });
    // Plan 40 K3: the other side of the transfer hears that it was marked.
    const byPayer = actorId === input.fromUserId;
    await notify(transaction, [
      {
        userId: byPayer ? input.toUserId : input.fromUserId,
        type: "SETTLEMENT_MARKED_PAID",
        tripId,
        actorId,
        data: {
          amount: minorUnitsToDecimalString(amount, currency),
          currency,
          by: byPayer ? "payer" : "receiver",
        },
      },
    ]);
    await recordTripActivity(transaction, {
      tripId,
      actorId,
      type: "PAYMENT_MARKED",
      data: {
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amount: minorUnitsToDecimalString(amount, currency),
        currency,
      },
    });
    return toSettlementPaymentDto(payment, currency);
  });
}

/** Removes a recorded payment (FEAT-01 S5). Only its payer or receiver, as a current member. */
/** Xóa một lần trả tiền (hoàn tác). */
export async function deleteSettlementPayment(
  actorId: string,
  tripId: string,
  paymentId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, actorId);
    await lockTrip(transaction, tripId);
    await requireCurrentMember(transaction, actorId, tripId);
    const payment = await transaction.settlementPayment.findFirst({
      where: { id: paymentId, tripId },
      select: { id: true, fromUserId: true, toUserId: true },
    });
    if (!payment)
      throw new AppError({
        code: "SETTLEMENT_PAYMENT_NOT_FOUND",
        message: "Settlement payment was not found.",
        status: 404,
      });
    requireParty(actorId, payment);
    await transaction.settlementPayment.delete({ where: { id: payment.id } });
  });
}
