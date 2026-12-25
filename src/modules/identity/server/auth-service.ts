import "server-only";

import { randomUUID } from "node:crypto";

import {
  AuthTokenType,
  Prisma,
  PublicPlanStatus,
  UserStatus,
  type User,
} from "@/generated/prisma/client";
import {
  AUTH_TOKEN_ISSUE_COOLDOWN_MS,
  EMAIL_VERIFICATION_TTL_MS,
  PASSWORD_RESET_TTL_MS,
} from "@/modules/identity/domain/constants";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import {
  hashPassword,
  performDummyPasswordVerification,
  verifyPassword,
} from "@/modules/identity/server/password";
import { createRawAuthToken, hashAuthToken } from "@/modules/identity/server/token";
import { createVerificationTicket } from "@/modules/identity/server/verification-ticket";
import { normalizeEmail, type RegisterInput } from "@/modules/identity/domain/validation";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { DEFAULT_LOCALE, type Locale } from "@/shared/i18n/locales";
import {
  emailDelivery,
  type AuthEmail,
  type EmailDelivery,
} from "@/modules/identity/server/email-service";
import { withAccountPermissionCutover } from "@/modules/collaboration/server";

interface AuthServiceDependencies {
  now?: () => Date;
  email?: EmailDelivery;
  /** Language of the email; English when the caller does not say. */
  locale?: Locale;
}

interface IssuedToken {
  email: string;
  rawToken: string;
}

/** Tạo lỗi link xác thực không hợp lệ hoặc hết hạn. */
const INVALID_AUTH_TOKEN = () =>
  new AppError({
    code: "INVALID_AUTH_TOKEN",
    message: "This authentication link is invalid or has expired.",
    status: 400,
  });

/** Kiểm tra lỗi trùng dữ liệu duy nhất. */
function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** Tạo link chứa token gửi trong email. */
function tokenLink(pathname: string, rawToken: string, callbackUrl?: string): string {
  const url = new URL(pathname, getAuthEnvironment().APP_URL);
  url.searchParams.set("token", rawToken);
  if (callbackUrl !== undefined) {
    url.searchParams.set("callbackUrl", getSafeAuthRedirect(callbackUrl));
  }
  return url.toString();
}

/** Gửi email, thất bại thì báo lỗi. */
async function deliverOrThrow(message: AuthEmail, delivery: EmailDelivery): Promise<void> {
  try {
    await delivery.send(message);
  } catch {
    throw new AppError({
      code: "EMAIL_DELIVERY_FAILED",
      message: "We could not send the email. Please use the resend option shortly.",
      status: 503,
    });
  }
}

/** Gửi email, thất bại chỉ ghi log để không lộ thông tin. */
async function deliverPrivately(message: AuthEmail, delivery: EmailDelivery): Promise<void> {
  try {
    await delivery.send(message);
  } catch (error) {
    console.error("Auth email delivery failed.", {
      kind: message.kind,
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

/** Đăng ký bằng email và mật khẩu, gửi email xác minh. */
export async function registerWithEmail(
  input: RegisterInput,
  dependencies: AuthServiceDependencies = {},
): Promise<{ verificationTicket: string }> {
  const now = dependencies.now?.() ?? new Date();
  const delivery = dependencies.email ?? emailDelivery;
  const canonicalEmail = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const rawToken = createRawAuthToken();
  const tokenHash = hashAuthToken(rawToken);
  let userId = "";

  try {
    await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          name: input.name.trim(),
          email: canonicalEmail,
          passwordHash,
        },
      });
      userId = user.id;

      await transaction.authToken.create({
        data: {
          userId: user.id,
          type: AuthTokenType.EMAIL_VERIFY,
          tokenHash,
          expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
          createdAt: now,
        },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError({
        code: "EMAIL_UNAVAILABLE",
        message: "An account cannot be created with this email.",
        status: 409,
      });
    }
    throw error;
  }

  await deliverOrThrow(
    {
      kind: "email-verification",
      to: canonicalEmail,
      link: tokenLink("/verify-email", rawToken, input.callbackUrl),
      locale: dependencies.locale ?? DEFAULT_LOCALE,
    },
    delivery,
  );
  // Plan 30 §7: lets the waiting tab learn about a verification done in another browser.
  return { verificationTicket: createVerificationTicket(userId, now) };
}

/** Tạo token mới thay token cũ. */
async function issueReplacementToken(
  email: string,
  type: AuthTokenType,
  now: Date,
): Promise<IssuedToken | null> {
  const canonicalEmail = normalizeEmail(email);
  const rawToken = createRawAuthToken();
  const tokenHash = hashAuthToken(rawToken);

  return prisma.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { email: canonicalEmail } });
    if (!user) return null;

    await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
    const lockedUser = await transaction.user.findUnique({ where: { id: user.id } });
    if (!lockedUser || lockedUser.status !== UserStatus.ACTIVE) return null;

    const eligible =
      type === AuthTokenType.EMAIL_VERIFY
        ? lockedUser.emailVerified === null && lockedUser.passwordHash !== null
        : lockedUser.passwordHash !== null;
    if (!eligible) return null;

    const cooldownBoundary = new Date(now.getTime() - AUTH_TOKEN_ISSUE_COOLDOWN_MS);
    const recentlyIssued = await transaction.authToken.findFirst({
      where: {
        userId: lockedUser.id,
        type,
        createdAt: { gt: cooldownBoundary },
      },
      select: { id: true },
    });
    if (recentlyIssued) return null;

    await transaction.authToken.updateMany({
      where: { userId: lockedUser.id, type, usedAt: null },
      data: { usedAt: now },
    });
    await transaction.authToken.create({
      data: {
        userId: lockedUser.id,
        type,
        tokenHash,
        expiresAt: new Date(
          now.getTime() +
            (type === AuthTokenType.EMAIL_VERIFY
              ? EMAIL_VERIFICATION_TTL_MS
              : PASSWORD_RESET_TTL_MS),
        ),
        createdAt: now,
      },
    });

    return { email: lockedUser.email, rawToken };
  });
}

/** Gửi lại email xác minh. */
export async function resendVerification(
  email: string,
  dependencies: AuthServiceDependencies = {},
  callbackUrl?: string,
): Promise<void> {
  const now = dependencies.now?.() ?? new Date();
  const delivery = dependencies.email ?? emailDelivery;
  const issued = await issueReplacementToken(email, AuthTokenType.EMAIL_VERIFY, now);
  if (!issued) return;

  await deliverPrivately(
    {
      kind: "email-verification",
      to: issued.email,
      link: tokenLink("/verify-email", issued.rawToken, callbackUrl),
      locale: dependencies.locale ?? DEFAULT_LOCALE,
    },
    delivery,
  );
}

/** Gửi email đặt lại mật khẩu. */
export async function requestPasswordReset(
  email: string,
  dependencies: AuthServiceDependencies = {},
): Promise<void> {
  const now = dependencies.now?.() ?? new Date();
  const delivery = dependencies.email ?? emailDelivery;
  const issued = await issueReplacementToken(email, AuthTokenType.PASSWORD_RESET, now);
  if (!issued) return;

  await deliverPrivately(
    {
      kind: "password-reset",
      to: issued.email,
      link: tokenLink("/reset-password", issued.rawToken),
      locale: dependencies.locale ?? DEFAULT_LOCALE,
    },
    delivery,
  );
}

/** Dùng token một lần và cập nhật người dùng. */
async function consumeAuthToken(
  rawToken: string,
  expectedType: AuthTokenType,
  mutateUser: (user: User, transaction: Prisma.TransactionClient) => Promise<void>,
  now: Date,
): Promise<void> {
  const tokenHash = hashAuthToken(rawToken);

  await prisma.$transaction(async (transaction) => {
    const candidate = await transaction.authToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!candidate) throw INVALID_AUTH_TOKEN();

    await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${candidate.userId} FOR UPDATE`;
    await transaction.$queryRaw`SELECT "id" FROM "AuthToken" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
    const token = await transaction.authToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !token ||
      token.type !== expectedType ||
      token.usedAt !== null ||
      token.expiresAt <= now ||
      token.user.status !== UserStatus.ACTIVE
    ) {
      throw INVALID_AUTH_TOKEN();
    }

    const claim = await transaction.authToken.updateMany({
      where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claim.count !== 1) throw INVALID_AUTH_TOKEN();

    await mutateUser(token.user, transaction);
  });
}

/** Xác minh email. */
export function verifyEmail(rawToken: string, now = new Date()): Promise<void> {
  return consumeAuthToken(
    rawToken,
    AuthTokenType.EMAIL_VERIFY,
    async (user, transaction) => {
      await transaction.user.update({ where: { id: user.id }, data: { emailVerified: now } });
    },
    now,
  );
}

/** Đặt lại mật khẩu. */
export async function resetPassword(
  rawToken: string,
  password: string,
  now = new Date(),
): Promise<void> {
  const passwordHash = await hashPassword(password);
  await consumeAuthToken(
    rawToken,
    AuthTokenType.PASSWORD_RESET,
    async (user, transaction) => {
      await transaction.user.update({ where: { id: user.id }, data: { passwordHash } });
    },
    now,
  );
}

/** Kiểm tra email và mật khẩu khi đăng nhập. */
export async function authenticateCredentials(
  email: string,
  password: string,
): Promise<{ user: User | null; emailNotVerified: boolean }> {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (!user?.passwordHash) {
    await performDummyPasswordVerification(password);
    return { user: null, emailNotVerified: false };
  }

  const passwordMatches = await verifyPassword(user.passwordHash, password);
  if (!passwordMatches || user.status !== UserStatus.ACTIVE) {
    return { user: null, emailNotVerified: false };
  }

  if (!user.emailVerified) return { user: null, emailNotVerified: true };
  return { user, emailNotVerified: false };
}

/** Quyết định cho phép đăng nhập bằng Google. */
export async function authorizeGoogleSignIn(input: {
  providerAccountId: string;
  email: string | null | undefined;
  emailVerified: boolean | null | undefined;
  userId?: string;
}): Promise<boolean> {
  if (!input.emailVerified || !input.email) return false;

  const linkedAccount = await prisma.account.findUnique({
    where: {
      provider_providerAccountId: {
        provider: "google",
        providerAccountId: input.providerAccountId,
      },
    },
    include: { user: true },
  });
  if (linkedAccount && linkedAccount.user.status !== UserStatus.ACTIVE) return false;

  const emailOwner = await prisma.user.findUnique({
    where: { email: normalizeEmail(input.email) },
  });
  if (emailOwner && emailOwner.status !== UserStatus.ACTIVE) return false;

  if (input.userId) {
    const currentUser = await prisma.user.findUnique({ where: { id: input.userId } });
    if (currentUser && currentUser.status !== UserStatus.ACTIVE) return false;
  }

  return true;
}

/** Bảo đảm tài khoản tồn tại và đang hoạt động. */
export async function assertActiveUser(userId: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  }
  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
  return user;
}

/** Xóa mềm tài khoản. */
export async function softDeleteUser(userId: string, now = new Date()): Promise<void> {
  await withAccountPermissionCutover(userId, async (transaction) => {
    const user = await transaction.user.findUnique({ where: { id: userId } });
    if (!user || user.status === UserStatus.DELETED) return;

    await transaction.authToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    await transaction.account.deleteMany({ where: { userId } });
    await transaction.publicPlan.updateMany({
      where: { authorId: userId, status: PublicPlanStatus.PUBLISHED },
      data: { status: PublicPlanStatus.UNPUBLISHED },
    });
    await transaction.user.update({
      where: { id: userId },
      data: {
        status: UserStatus.DELETED,
        email: `deleted+${userId}+${randomUUID()}@deleted.invalid`,
        passwordHash: null,
      },
    });
  });
}

/** Khóa (cấm) tài khoản. */
export async function banUser(userId: string, now = new Date()): Promise<void> {
  await withAccountPermissionCutover(userId, async (transaction) => {
    await transaction.authToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    await transaction.publicPlan.updateMany({
      where: { authorId: userId, status: PublicPlanStatus.PUBLISHED },
      data: { status: PublicPlanStatus.UNPUBLISHED },
    });
    await transaction.user.update({ where: { id: userId }, data: { status: UserStatus.BANNED } });
  });
}
