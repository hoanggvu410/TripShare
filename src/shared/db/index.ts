import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { getAuthEnvironment } from "@/shared/env/server";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Tạo kết nối database Prisma. */
function createPrismaClient() {
  const environment = getAuthEnvironment();
  const adapter = new PrismaPg({ connectionString: environment.DATABASE_URL });

  // Wait up to 10 s for a free connection (Prisma default: 2 s). The trip overview opens nine
  // transactions at once on a pool of ten, and Neon needs a moment to wake up: a slower page is
  // better than "Could not load this trip". The 5 s limit of a running transaction is unchanged.
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 10_000 } });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
