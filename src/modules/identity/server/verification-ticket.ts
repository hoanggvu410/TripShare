import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { EMAIL_VERIFICATION_TTL_MS } from "@/modules/identity/domain/constants";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";

// Plan 30 §7 backlog: the "Check your email" tab learns that the address was verified even when the
// link was opened elsewhere (the Gmail app's own browser, another device), where the same-browser
// signal (email-verified-signal) cannot reach. Registration hands that tab a signed ticket for the
// new account; only its holder can ask whether that account is verified. Stateless: an HMAC over
// the user id and an expiry, keyed with AUTH_SECRET, so no table is needed.

const PURPOSE = "tripshare-verify-wait-v1";
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Ký phần nội dung của vé chờ xác minh. */
function sign(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(`${PURPOSE}:${payload}`).digest();
}

/** Tạo vé cho tab đang chờ xác minh email của một tài khoản mới (hết hạn cùng link xác minh). */
export function createVerificationTicket(
  userId: string,
  now: Date = new Date(),
  secret: string = getAuthEnvironment().AUTH_SECRET,
): string {
  const expires = Math.floor((now.getTime() + EMAIL_VERIFICATION_TTL_MS) / 1000);
  const payload = `${userId}.${expires}`;
  return `${Buffer.from(payload, "utf8").toString("base64url")}.${sign(payload, secret).toString("base64url")}`;
}

/** Đọc vé: trả id tài khoản khi chữ ký đúng và vé còn hạn, không thì null. */
export function readVerificationTicket(
  ticket: string,
  now: Date = new Date(),
  secret: string = getAuthEnvironment().AUTH_SECRET,
): string | null {
  const parts = ticket.split(".");
  if (parts.length !== 2 || ticket.length > 300) return null;
  const [encoded, signature] = parts;
  const payload = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = sign(payload, secret);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const match = /^(.+)\.(\d{1,12})$/.exec(payload);
  if (!match || !USER_ID.test(match[1])) return null;
  if (Number(match[2]) * 1000 <= now.getTime()) return null;
  return match[1];
}

/** GET /api/v1/auth/verification-status: has the account behind this ticket been verified? */
export interface VerificationStatusDto {
  verified: boolean;
}

/** Trả trạng thái xác minh của tài khoản trong vé; vé sai hoặc hết hạn thì báo 400. */
export async function getVerificationStatus(
  ticket: string,
  now: Date = new Date(),
): Promise<VerificationStatusDto> {
  const userId = readVerificationTicket(ticket, now);
  if (!userId) {
    throw new AppError({
      code: "INVALID_TICKET",
      message: "This waiting page has expired. Sign in or request a new link.",
      status: 400,
    });
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerified: true },
  });
  return { verified: Boolean(user?.emailVerified) };
}
