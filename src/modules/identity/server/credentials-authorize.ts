import "server-only";

import { CredentialsSignin } from "next-auth";

import { authenticateCredentials } from "@/modules/identity/server/auth-service";
import { credentialsSchema } from "@/modules/identity/domain/validation";
import { AppError } from "@/shared/http/errors";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";

export class EmailNotVerifiedError extends CredentialsSignin {
  code = "email_not_verified";
}

export class RateLimitedError extends CredentialsSignin {
  code = "rate_limited";
}

export interface AuthorizedUser {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

/**
 * The Credentials provider's `authorize` (server/auth.ts). Kept here so integration tests can call
 * it: password attempts are capped per IP and per email (M9-B2) before Argon2id runs.
 */
/** Xác thực đăng nhập bằng mật khẩu cho NextAuth, có giới hạn số lần. */
export async function authorizeCredentials(
  rawCredentials: Partial<Record<"email" | "password", unknown>>,
  headers: Headers,
): Promise<AuthorizedUser | null> {
  const parsed = credentialsSchema.safeParse({
    email: rawCredentials.email,
    password: rawCredentials.password,
  });
  if (!parsed.success) return null;

  try {
    await enforceRateLimits([
      { rule: RATE_LIMITS.loginByIp, subject: clientIp(headers) },
      { rule: RATE_LIMITS.loginByEmail, subject: parsed.data.email },
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "RATE_LIMITED") throw new RateLimitedError();
    throw error;
  }

  const result = await authenticateCredentials(parsed.data.email, parsed.data.password);
  if (result.emailNotVerified) throw new EmailNotVerifiedError();
  if (!result.user) return null;

  return {
    id: result.user.id,
    name: result.user.name,
    email: result.user.email,
    image: result.user.image,
  };
}
