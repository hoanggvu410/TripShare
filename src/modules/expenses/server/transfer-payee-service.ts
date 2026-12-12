import "server-only";

import type { TransferPayeeDto } from "@/modules/expenses/domain/dto";
import { getSettlement } from "@/modules/expenses/server/settlement-service";
import { toBankAccountDto } from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/**
 * The payee account for a VietQR transfer. A member's account is shown only to a member who owes
 * them right now (an open suggested transfer from the viewer to the payee), and only in VND trips.
 */
/** Lấy tài khoản nhận tiền của người mình đang nợ, kèm số tiền cần chuyển. */
export async function getTransferPayee(
  userId: string,
  tripId: string,
  toUserId: string,
): Promise<TransferPayeeDto> {
  // getSettlement checks the account is active and the viewer is a member of the trip.
  const settlement = await getSettlement(userId, tripId);
  if (settlement.currency !== "VND")
    throw new AppError({
      code: "VIETQR_VND_ONLY",
      message: "VietQR transfers are available only for trips in VND.",
      status: 422,
    });
  const transfer = settlement.transfers.find(
    (item) => item.fromUserId === userId && item.toUserId === toUserId,
  );
  if (!transfer)
    throw new AppError({
      code: "TRANSFER_NOT_FOUND",
      message: "You do not owe this member in this trip.",
      status: 404,
    });
  const payee = await prisma.user.findUnique({
    where: { id: toUserId },
    select: { bankBin: true, bankAccountNumber: true, bankAccountName: true },
  });
  return { amount: transfer.amount, bankAccount: payee ? toBankAccountDto(payee) : null };
}
