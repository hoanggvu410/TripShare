// Plan 41 L8: the member who is owed asks the member who owes them to pay the suggested transfer.
// It is a notification only; at most one per pair and trip every 24 hours.
import "server-only";

import { lockActiveActor, lockTrip } from "@/modules/expenses/server/expense-locks";
import { readTripSettlement } from "@/modules/expenses/server/settlement-service";
import { notify } from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

export const PAYMENT_REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Nhắc người đang nợ mình trả khoản chuyển gợi ý. */
export async function remindPayment(
  actorId: string,
  tripId: string,
  input: { fromUserId: string },
  now = new Date(),
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, actorId);
    const currency = await lockTrip(transaction, tripId);
    const member = await transaction.tripMember.findUnique({
      where: { tripId_userId: { tripId, userId: actorId } },
      select: { userId: true },
    });
    if (!member) {
      throw new AppError({
        code: "FORBIDDEN",
        message: "You do not have access to this trip.",
        status: 403,
      });
    }
    const { transfers } = await readTripSettlement(transaction, tripId, currency);
    const transfer = transfers.find(
      (item) => item.fromUserId === input.fromUserId && item.toUserId === actorId,
    );
    if (!transfer) {
      throw new AppError({
        code: "TRANSFER_NOT_FOUND",
        message: "This member does not owe you anything in this trip.",
        status: 404,
      });
    }
    const recent = await transaction.notification.count({
      where: {
        userId: input.fromUserId,
        actorId,
        tripId,
        type: "PAYMENT_REMINDER",
        createdAt: { gt: new Date(now.getTime() - PAYMENT_REMINDER_COOLDOWN_MS) },
      },
    });
    if (recent > 0) {
      throw new AppError({
        code: "REMINDER_TOO_SOON",
        message: "You already reminded this member today. Try again tomorrow.",
        status: 429,
      });
    }
    await notify(
      transaction,
      [
        {
          userId: input.fromUserId,
          type: "PAYMENT_REMINDER",
          tripId,
          actorId,
          data: { amount: transfer.amount, currency },
        },
      ],
      now,
    );
  });
}
