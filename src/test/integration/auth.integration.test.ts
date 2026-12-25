import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { AuthTokenType, UserStatus } from "@/generated/prisma/client";
import {
  tripShareAdapter,
  hashPassword,
  createRawAuthToken,
  hashAuthToken,
  assertActiveUser,
  authenticateCredentials,
  authorizeGoogleSignIn,
  banUser,
  getVerificationStatus,
  registerWithEmail,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  softDeleteUser,
  verifyEmail,
} from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import type { AuthEmail, EmailDelivery } from "@/modules/identity/server";

class CapturingEmailDelivery implements EmailDelivery {
  readonly messages: AuthEmail[] = [];

  async send(message: AuthEmail) {
    this.messages.push(message);
  }
}

function rawTokenFrom(message: AuthEmail): string {
  const token = new URL(message.link).searchParams.get("token");
  if (!token) throw new Error("Captured auth email is missing its token.");
  return token;
}

async function clearAuthTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: {
      sourcePublicPlanId: null,
      sourceAuthorId: null,
      sourceAuthorNameSnapshot: null,
    },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

beforeEach(clearAuthTables);

afterAll(async () => {
  await clearAuthTables();
  await prisma.$disconnect();
});

describe("M1 PostgreSQL auth", () => {
  it("applies required defaults and database uniqueness", async () => {
    const user = await prisma.user.create({ data: { email: "defaults@example.com" } });
    expect(user.status).toBe(UserStatus.ACTIVE);
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);

    await expect(
      prisma.user.create({ data: { email: "defaults@example.com" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("allows only one concurrent registration for a canonical email", async () => {
    const delivery = new CapturingEmailDelivery();
    const attempts = await Promise.allSettled([
      registerWithEmail(
        { name: "Linh", email: " LINH@example.com ", password: "first-password" },
        { email: delivery },
      ),
      registerWithEmail(
        { name: "Other", email: "linh@EXAMPLE.COM", password: "second-password" },
        { email: delivery },
      ),
    ]);

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
    expect(await prisma.user.count({ where: { email: "linh@example.com" } })).toBe(1);
    expect(delivery.messages).toHaveLength(1);
  });

  it("keeps a committed registration recoverable when email delivery fails", async () => {
    const failingDelivery: EmailDelivery = {
      async send() {
        throw new Error("provider unavailable");
      },
    };

    await expect(
      registerWithEmail(
        {
          name: "Recovery",
          email: "delivery-failure@example.com",
          password: "recovery-password",
        },
        { email: failingDelivery },
      ),
    ).rejects.toMatchObject({ code: "EMAIL_DELIVERY_FAILED", status: 503 });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: "delivery-failure@example.com" },
    });
    const originalToken = await prisma.authToken.findFirstOrThrow({ where: { userId: user.id } });
    const delivery = new CapturingEmailDelivery();
    await resendVerification(user.email, {
      email: delivery,
      now: () => new Date(originalToken.createdAt.getTime() + 61_000),
    });
    expect(delivery.messages).toHaveLength(1);
  });

  it("server-allowlists callback destinations embedded in verification links", async () => {
    const delivery = new CapturingEmailDelivery();
    await registerWithEmail(
      {
        name: "Safe callback",
        email: "safe-callback@example.com",
        password: "verified-password",
        callbackUrl: "https://evil.example/steal",
      },
      { email: delivery },
    );

    expect(new URL(delivery.messages[0]!.link).searchParams.get("callbackUrl")).toBe("/discover");
  });

  it("consumes an email verification token at most once under concurrency", async () => {
    const delivery = new CapturingEmailDelivery();
    await registerWithEmail(
      { name: "Mai", email: "mai@example.com", password: "verified-password" },
      { email: delivery },
    );
    const token = rawTokenFrom(delivery.messages[0]!);

    const attempts = await Promise.allSettled([verifyEmail(token), verifyEmail(token)]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { email: "mai@example.com" } })).emailVerified,
    ).toBeInstanceOf(Date);
  });

  it("lets the waiting tab learn that the email was verified in another browser", async () => {
    const delivery = new CapturingEmailDelivery();
    const { verificationTicket } = await registerWithEmail(
      { name: "Waiting", email: "waiting@example.com", password: "waiting-password" },
      { email: delivery },
    );

    await expect(getVerificationStatus(verificationTicket)).resolves.toEqual({ verified: false });
    await verifyEmail(rawTokenFrom(delivery.messages[0]!));
    await expect(getVerificationStatus(verificationTicket)).resolves.toEqual({ verified: true });

    const tampered = `${verificationTicket.split(".")[0]}.${"A".repeat(43)}`;
    await expect(getVerificationStatus(tampered)).rejects.toMatchObject({
      code: "INVALID_TICKET",
      status: 400,
    });
    const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
    await expect(getVerificationStatus(verificationTicket, tomorrow)).rejects.toMatchObject({
      code: "INVALID_TICKET",
    });
  });

  it("serializes replacement issuance and sends only the newest token", async () => {
    const now = new Date("2026-09-27T12:00:00.000Z");
    const user = await prisma.user.create({
      data: {
        email: "resend@example.com",
        passwordHash: await hashPassword("resend-password"),
      },
    });
    await prisma.authToken.create({
      data: {
        userId: user.id,
        type: AuthTokenType.EMAIL_VERIFY,
        tokenHash: "a".repeat(64),
        expiresAt: new Date(now.getTime() + 60_000),
        createdAt: new Date(now.getTime() - 120_000),
      },
    });
    const delivery = new CapturingEmailDelivery();

    await Promise.all([
      resendVerification(user.email, { email: delivery, now: () => now }),
      resendVerification(user.email, { email: delivery, now: () => now }),
    ]);

    expect(delivery.messages).toHaveLength(1);
    expect(
      await prisma.authToken.count({
        where: { userId: user.id, type: AuthTokenType.EMAIL_VERIFY, usedAt: null },
      }),
    ).toBe(1);
  });

  it("resets a password atomically without verifying email or disabling an active JWT identity", async () => {
    const user = await prisma.user.create({
      data: {
        email: "reset@example.com",
        passwordHash: await hashPassword("previous-password"),
      },
    });
    const delivery = new CapturingEmailDelivery();
    await requestPasswordReset(user.email, { email: delivery });
    const token = rawTokenFrom(delivery.messages[0]!);

    await resetPassword(token, "replacement-password");
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.emailVerified).toBeNull();
    expect(
      (await authenticateCredentials(user.email, "replacement-password")).emailNotVerified,
    ).toBe(true);
    await expect(assertActiveUser(user.id)).resolves.toMatchObject({ id: user.id });
    await expect(resetPassword(token, "another-password")).rejects.toMatchObject({
      code: "INVALID_AUTH_TOKEN",
    });
  });

  it("rolls back the token claim when the password update fails", async () => {
    const originalHash = await hashPassword("original-password");
    const user = await prisma.user.create({
      data: {
        email: "rollback@example.com",
        emailVerified: new Date(),
        passwordHash: originalHash,
      },
    });
    const rawToken = createRawAuthToken();
    const token = await prisma.authToken.create({
      data: {
        userId: user.id,
        type: AuthTokenType.PASSWORD_RESET,
        tokenHash: hashAuthToken(rawToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION test_reject_password_update() RETURNS trigger AS $$
      BEGIN
        IF NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" THEN
          RAISE EXCEPTION 'intentional reset failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER test_reject_password_update
      BEFORE UPDATE ON "User"
      FOR EACH ROW EXECUTE FUNCTION test_reject_password_update();
    `);
    try {
      await expect(resetPassword(rawToken, "replacement-password")).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`
        DROP TRIGGER IF EXISTS test_reject_password_update ON "User";
        DROP FUNCTION IF EXISTS test_reject_password_update();
      `);
    }

    expect(
      (await prisma.authToken.findUniqueOrThrow({ where: { id: token.id } })).usedAt,
    ).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(
      originalHash,
    );
  });

  it("rejects wrong-type and disabled-user tokens without leaking the reason", async () => {
    const user = await prisma.user.create({
      data: {
        email: "invalid-token@example.com",
        passwordHash: await hashPassword("invalid-token-password"),
      },
    });
    const wrongTypeRaw = createRawAuthToken();
    await prisma.authToken.create({
      data: {
        userId: user.id,
        type: AuthTokenType.PASSWORD_RESET,
        tokenHash: hashAuthToken(wrongTypeRaw),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await expect(verifyEmail(wrongTypeRaw)).rejects.toMatchObject({ code: "INVALID_AUTH_TOKEN" });

    const verifyRaw = createRawAuthToken();
    await prisma.authToken.create({
      data: {
        userId: user.id,
        type: AuthTokenType.EMAIL_VERIFY,
        tokenHash: hashAuthToken(verifyRaw),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await banUser(user.id);
    await expect(verifyEmail(verifyRaw)).rejects.toMatchObject({ code: "INVALID_AUTH_TOKEN" });
  });

  it("serializes token consumption with soft-delete and leaves no usable old identity", async () => {
    const user = await prisma.user.create({
      data: {
        email: "disable-race@example.com",
        passwordHash: await hashPassword("disable-race-password"),
      },
    });
    const rawToken = createRawAuthToken();
    await prisma.authToken.create({
      data: {
        userId: user.id,
        type: AuthTokenType.EMAIL_VERIFY,
        tokenHash: hashAuthToken(rawToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const outcomes = await Promise.allSettled([softDeleteUser(user.id), verifyEmail(rawToken)]);
    expect(outcomes[0]?.status).toBe("fulfilled");
    const deleted = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(deleted.status).toBe(UserStatus.DELETED);
    expect(await prisma.authToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);
  });

  it("atomically invalidates an unverified password when verified Google is linked", async () => {
    const user = await prisma.user.create({
      data: {
        email: "google-link@example.com",
        passwordHash: await hashPassword("unverified-password"),
        authTokens: {
          create: [
            {
              type: AuthTokenType.EMAIL_VERIFY,
              tokenHash: "b".repeat(64),
              expiresAt: new Date(Date.now() + 60_000),
            },
            {
              type: AuthTokenType.PASSWORD_RESET,
              tokenHash: "c".repeat(64),
              expiresAt: new Date(Date.now() + 60_000),
            },
          ],
        },
      },
    });

    await tripShareAdapter.linkAccount!({
      userId: user.id,
      type: "oidc",
      provider: "google",
      providerAccountId: "google-link-id",
    });

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.emailVerified).toBeInstanceOf(Date);
    expect(updated.passwordHash).toBeNull();
    expect(await prisma.authToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);
    expect(await prisma.account.count({ where: { userId: user.id } })).toBe(1);
  });

  it("releases DELETED identity while preserving history under a different User id", async () => {
    const original = await prisma.user.create({
      data: {
        email: "reuse@example.com",
        emailVerified: new Date(),
        accounts: {
          create: { type: "oidc", provider: "google", providerAccountId: "reusable-google" },
        },
      },
    });

    await softDeleteUser(original.id);
    const deleted = await prisma.user.findUniqueOrThrow({ where: { id: original.id } });
    expect(deleted.status).toBe(UserStatus.DELETED);
    expect(deleted.email).not.toBe("reuse@example.com");
    expect(await prisma.account.count({ where: { userId: original.id } })).toBe(0);
    await expect(assertActiveUser(original.id)).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });

    const replacement = await prisma.user.create({ data: { email: "reuse@example.com" } });
    expect(replacement.id).not.toBe(original.id);
    await tripShareAdapter.linkAccount!({
      userId: replacement.id,
      type: "oidc",
      provider: "google",
      providerAccountId: "reusable-google",
    });
    expect(await prisma.account.count({ where: { userId: replacement.id } })).toBe(1);
  });

  it("keeps BANNED email and Google identity unavailable", async () => {
    const user = await prisma.user.create({
      data: {
        email: "banned@example.com",
        emailVerified: new Date(),
        accounts: {
          create: { type: "oidc", provider: "google", providerAccountId: "banned-google" },
        },
      },
    });
    await banUser(user.id);

    await expect(
      prisma.user.create({ data: { email: "banned@example.com" } }),
    ).rejects.toMatchObject({ code: "P2002" });
    await expect(
      authorizeGoogleSignIn({
        providerAccountId: "banned-google",
        email: "banned@example.com",
        emailVerified: true,
      }),
    ).resolves.toBe(false);
    expect(await prisma.account.count({ where: { userId: user.id } })).toBe(1);
  });

  it("rejects Google profiles without verified email and never exposes password hashes", async () => {
    await expect(
      authorizeGoogleSignIn({
        providerAccountId: "unverified-google",
        email: "oauth@example.com",
        emailVerified: false,
      }),
    ).resolves.toBe(false);

    const user = await prisma.user.create({
      data: {
        email: "dto@example.com",
        passwordHash: await hashPassword("private-password"),
      },
    });
    const adapterUser = await tripShareAdapter.getUser!(user.id);
    expect(adapterUser).not.toHaveProperty("passwordHash");
  });
});
