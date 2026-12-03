import "server-only";

import type { Adapter, AdapterAccount, AdapterUser } from "next-auth/adapters";

import { UserStatus, type Account, type User } from "@/generated/prisma/client";
import { normalizeEmail } from "@/modules/identity/domain/validation";
import { prisma } from "@/shared/db";

type AdapterUserWithStatus = AdapterUser & { status: UserStatus };

/** Đổi user trong database sang dạng của NextAuth. */
function toAdapterUser(user: User): AdapterUserWithStatus {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.image,
    status: user.status,
  };
}

/** Đổi tài khoản liên kết sang dạng của NextAuth. */
function toAdapterAccount(account: Account): AdapterAccount {
  return {
    userId: account.userId,
    type: account.type as AdapterAccount["type"],
    provider: account.provider,
    providerAccountId: account.providerAccountId,
    refresh_token: account.refreshToken ?? undefined,
    access_token: account.accessToken ?? undefined,
    expires_at: account.expiresAt ?? undefined,
    token_type: account.tokenType?.toLowerCase() as Lowercase<string> | undefined,
    scope: account.scope ?? undefined,
    id_token: account.idToken ?? undefined,
    session_state: account.sessionState ?? undefined,
  };
}

export const tripShareAdapter: Adapter = {
  async createUser(user) {
    const created = await prisma.user.create({
      data: {
        name: user.name,
        email: normalizeEmail(user.email),
        emailVerified: new Date(),
        image: user.image,
      },
    });
    return toAdapterUser(created);
  },

  async getUser(id) {
    const user = await prisma.user.findUnique({ where: { id } });
    return user ? toAdapterUser(user) : null;
  },

  async getUserByEmail(email) {
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    return user ? toAdapterUser(user) : null;
  },

  async getUserByAccount({ provider, providerAccountId }) {
    const account = await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId } },
      include: { user: true },
    });
    return account ? toAdapterUser(account.user) : null;
  },

  async updateUser(user) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(user.name !== undefined ? { name: user.name } : {}),
        ...(user.image !== undefined ? { image: user.image } : {}),
        ...(user.emailVerified !== undefined ? { emailVerified: user.emailVerified } : {}),
      },
    });
    return toAdapterUser(updated);
  },

  async linkAccount(account) {
    const linked = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${account.userId} FOR UPDATE`;
      const user = await transaction.user.findUnique({ where: { id: account.userId } });
      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new Error("OAuth account cannot be linked.");
      }

      const now = new Date();
      if (account.provider === "google" && user.emailVerified === null) {
        await transaction.authToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: now },
        });
        await transaction.user.update({
          where: { id: user.id },
          data: { emailVerified: now, passwordHash: null },
        });
      }

      return transaction.account.create({
        data: {
          userId: account.userId,
          type: account.type,
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          refreshToken: account.refresh_token?.toString(),
          accessToken: account.access_token?.toString(),
          expiresAt:
            typeof account.expires_at === "number" ? Math.trunc(account.expires_at) : undefined,
          tokenType: account.token_type?.toString(),
          scope: account.scope?.toString(),
          idToken: account.id_token?.toString(),
          sessionState: account.session_state?.toString(),
        },
      });
    });

    return toAdapterAccount(linked);
  },

  async unlinkAccount({ provider, providerAccountId }) {
    const removed = await prisma.account.delete({
      where: { provider_providerAccountId: { provider, providerAccountId } },
    });
    return toAdapterAccount(removed);
  },

  async getAccount(providerAccountId, provider) {
    const account = await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId } },
    });
    return account ? toAdapterAccount(account) : null;
  },
};
