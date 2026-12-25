import "server-only";

import { createHash } from "node:crypto";

import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";

export interface RateLimitRule {
  /** Stable rule name; part of the stored key. */
  name: string;
  limit: number;
  windowSeconds: number;
}

/** M9-B2 limits (plan 25 D7). Fixed windows; tune here, no migration needed. */
export const RATE_LIMITS = {
  loginByIp: { name: "login-ip", limit: 30, windowSeconds: 15 * 60 },
  loginByEmail: { name: "login-email", limit: 10, windowSeconds: 15 * 60 },
  register: { name: "register-ip", limit: 5, windowSeconds: 60 * 60 },
  emailRequest: { name: "email-request-ip", limit: 5, windowSeconds: 60 * 60 },
  tokenUse: { name: "token-use-ip", limit: 20, windowSeconds: 60 * 60 },
  // Plan 30 §7: the "Check your email" tab polls every 10 s while visible, for up to 30 minutes.
  verificationStatus: { name: "verification-status-ip", limit: 240, windowSeconds: 60 * 60 },
  placeSearch: { name: "place-search-user", limit: 60, windowSeconds: 60 },
  // AI-01 (plan 29 D2). Day windows start at 00:00 UTC. A retry inside one request is not counted.
  planDraftHour: { name: "plan-draft-user-hour", limit: 5, windowSeconds: 60 * 60 },
  planDraftDay: { name: "plan-draft-user-day", limit: 15, windowSeconds: 24 * 60 * 60 },
  /** Subject "global": keeps all users together under the provider's free-tier quota. */
  planDraftGlobalDay: { name: "plan-draft-global-day", limit: 100, windowSeconds: 24 * 60 * 60 },
  planDraftCreate: { name: "plan-draft-create-user", limit: 20, windowSeconds: 60 * 60 },
  // Receipt scan (2026-12-13): one AI call (two at most) per request, on the same free quota.
  receiptScanHour: { name: "receipt-scan-user-hour", limit: 10, windowSeconds: 60 * 60 },
  receiptScanDay: { name: "receipt-scan-user-day", limit: 30, windowSeconds: 24 * 60 * 60 },
  receiptScanGlobalDay: {
    name: "receipt-scan-global-day",
    limit: 150,
    windowSeconds: 24 * 60 * 60,
  },
  // Plan 40 K0.4: a wrong confirmation email is cheap to retry, the account cutover is not.
  accountDelete: { name: "account-delete-user", limit: 5, windowSeconds: 60 * 60 },
  // Wave A (plan 30 A-D8): destination suggestions while typing, per signed-in user.
  destinationSuggest: { name: "destination-suggest-user", limit: 60, windowSeconds: 60 },
  // Plan 40 K2: liking a saved place, per signed-in user.
  placeVote: { name: "place-vote-user", limit: 60, windowSeconds: 60 },
  // Plan 41 L4: starting polls and voting in them, per signed-in user.
  pollWrite: { name: "poll-write-user", limit: 60, windowSeconds: 60 },
  // Plan 40 K3: marking notifications read, per signed-in user.
  notificationRead: { name: "notification-read-user", limit: 60, windowSeconds: 60 },
  // Wave B (plan 31 B-D6). Views: subject is the user id, or "ip:<address>" for guests.
  publicPlanLike: { name: "public-plan-like-user", limit: 60, windowSeconds: 60 },
  publicPlanComment: { name: "public-plan-comment-user", limit: 10, windowSeconds: 60 * 60 },
  publicPlanView: { name: "public-plan-view", limit: 120, windowSeconds: 60 * 60 },
  // Plan 41 L14: reports of plans and comments, per signed-in user.
  contentReport: { name: "content-report-user", limit: 20, windowSeconds: 60 * 60 },
  // Wave C (plan 32 C-D5). Day windows start at 00:00 UTC.
  assistantHour: { name: "assistant-user-hour", limit: 15, windowSeconds: 60 * 60 },
  assistantDay: { name: "assistant-user-day", limit: 50, windowSeconds: 24 * 60 * 60 },
  /** Subject "global": keeps the assistant inside its share of the free-tier quota. */
  assistantGlobalDay: { name: "assistant-global-day", limit: 150, windowSeconds: 24 * 60 * 60 },
  // Wave D (plan 33 D-D12). Day windows start at 00:00 UTC.
  photoUploadHour: { name: "photo-upload-user-hour", limit: 20, windowSeconds: 60 * 60 },
  photoUploadDay: { name: "photo-upload-user-day", limit: 40, windowSeconds: 24 * 60 * 60 },
  /** Subject "global": keeps uploads under the Blob Hobby advanced-operation quota. */
  photoUploadGlobalDay: { name: "photo-upload-global-day", limit: 60, windowSeconds: 24 * 60 * 60 },
  /**
   * Wave E (plan 34 §4.1), subject "global": stays under LocationIQ's free 5,000 requests/day.
   * A provider cap, not a user limit: callers use `consumeRateLimit` so RATE_LIMIT_DISABLED does
   * not turn it off; over the cap lookups go to Photon.
   */
  geocodeLocationIqDay: {
    name: "geocode-locationiq-global-day",
    limit: 4_500,
    windowSeconds: 24 * 60 * 60,
  },
  /**
   * Plan 41 L-D19, subject "global": the part of the cap above that typing in the place search may
   * use while Photon is down, so an outage leaves the rest for plan drafts and the assistant.
   */
  placeSearchLocationIqDay: {
    name: "place-search-locationiq-global-day",
    limit: 1_500,
    windowSeconds: 24 * 60 * 60,
  },
} as const satisfies Record<string, RateLimitRule>;

const CLEANUP_PROBABILITY = 0.01;
const RETENTION_SECONDS = 24 * 60 * 60;

/**
 * `RATE_LIMIT_DISABLED=1` turns limits off for local E2E (many sign-ups from one IP). It is
 * ignored in production so a stray variable cannot remove the protection there.
 */
/** Kiểm tra có bật giới hạn số lần gọi. */
export function rateLimitingEnabled(): boolean {
  return process.env.NODE_ENV === "production" || process.env.RATE_LIMIT_DISABLED !== "1";
}

/** First address in `x-forwarded-for` (set by the host), then `x-real-ip`, else "unknown". */
/** Lấy địa chỉ IP người gọi. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Subjects are stored hashed so the table never holds raw IPs, emails or user ids. */
/** Tạo khóa giới hạn đã băm. */
export function rateLimitKey(rule: RateLimitRule, subject: string): string {
  const digest = createHash("sha256").update(subject.trim().toLowerCase()).digest("hex");
  return `${rule.name}:${digest.slice(0, 48)}`;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
}

/** Counts one request against `rule` for `subject` atomically and reports whether it fits. */
/** Tính một lượt gọi và kiểm tra còn hạn mức. */
export async function consumeRateLimit(
  rule: RateLimitRule,
  subject: string,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count")
    VALUES (${rateLimitKey(rule, subject)}, ${windowStart}, 1)
    ON CONFLICT ("key", "windowStart")
    DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
    RETURNING "count"
  `;
  const count = Number(rows[0]?.count ?? 1);
  if (Math.random() < CLEANUP_PROBABILITY) {
    const cutoff = new Date(now.getTime() - RETENTION_SECONDS * 1000);
    await prisma.rateLimitBucket.deleteMany({ where: { windowStart: { lt: cutoff } } });
  }
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000),
  );
  return { allowed: count <= rule.limit, count, retryAfterSeconds };
}

/** Tạo lỗi gọi quá nhiều lần. */
export function rateLimitedError(retryAfterSeconds: number): AppError {
  return new AppError({
    code: "RATE_LIMITED",
    message: "Too many requests. Try again later.",
    status: 429,
    retryAfterSeconds,
  });
}

/**
 * Throws `429 RATE_LIMITED` when any rule is exceeded. Fails open (logs, allows the request)
 * if the counter table cannot be reached, so a limiter fault never takes the app down.
 */
/** Áp nhiều giới hạn cùng lúc. */
export async function enforceRateLimits(
  checks: ReadonlyArray<{ rule: RateLimitRule; subject: string }>,
): Promise<void> {
  if (!rateLimitingEnabled()) return;
  let blocked: RateLimitResult | undefined;
  for (const { rule, subject } of checks) {
    let result: RateLimitResult;
    try {
      result = await consumeRateLimit(rule, subject);
    } catch (error) {
      logUnexpectedError(error, { route: `rate-limit:${rule.name}` });
      continue;
    }
    if (!result.allowed && (!blocked || result.retryAfterSeconds > blocked.retryAfterSeconds)) {
      blocked = result;
    }
  }
  if (blocked) throw rateLimitedError(blocked.retryAfterSeconds);
}
