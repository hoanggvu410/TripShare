import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/shared/http/errors";

/** Chặn đổi tiền tệ khi đã có khoản chi. */
export async function assertTripCurrencyChangeAllowed(
  transaction: Prisma.TransactionClient,
  tripId: string,
  requestedCurrency: string | undefined,
) {
  const rows = await transaction.$queryRaw<Array<{ currency: string }>>`
    SELECT "currency" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  const trip = rows[0];
  if (!trip)
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  if (requestedCurrency !== undefined && requestedCurrency !== trip.currency) {
    // FEAT-01 S7: recorded SettlementPayments lock the currency like Expenses do.
    const [expenses, payments] = await Promise.all([
      transaction.expense.count({ where: { tripId } }),
      transaction.settlementPayment.count({ where: { tripId } }),
    ]);
    if (expenses > 0 || payments > 0) {
      throw new AppError({
        code: "TRIP_CURRENCY_LOCKED",
        message: "Trip currency cannot change after expenses or payments are recorded.",
        status: 409,
      });
    }
  }
  return trip.currency;
}
