import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/shared/http/errors";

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
    if (await transaction.expense.count({ where: { tripId } })) {
      throw new AppError({
        code: "TRIP_CURRENCY_LOCKED",
        message: "Trip currency cannot change after expenses are recorded.",
        status: 409,
      });
    }
  }
  return trip.currency;
}
