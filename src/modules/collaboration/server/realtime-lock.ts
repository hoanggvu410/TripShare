import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export async function lockTripRealtime(transaction: Prisma.TransactionClient, tripId: string) {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${tripId}))`;
}
