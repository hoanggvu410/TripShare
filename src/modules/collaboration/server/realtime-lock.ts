import "server-only";

import type { Prisma } from "@/generated/prisma/client";

/** Khóa chuyến đi trong database để thao tác thời gian thực không chồng nhau. */
export async function lockTripRealtime(transaction: Prisma.TransactionClient, tripId: string) {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${tripId}))`;
}
