import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as forgotPassword } from "@/app/api/v1/auth/forgot-password/route";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import {
  consumeRateLimit,
  enforceRateLimits,
  rateLimitKey,
  RATE_LIMITS,
  type RateLimitRule,
} from "@/shared/http/rate-limit";

const rule: RateLimitRule = { name: "it-test", limit: 5, windowSeconds: 60 };

describe("M9-B2 PostgreSQL rate limiting", () => {
  beforeEach(async () => {
    await prisma.rateLimitBucket.deleteMany();
    // The integration config disables limits for other suites; this one exercises them.
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await prisma.rateLimitBucket.deleteMany();
  });

  it("counts within a fixed window and starts over in the next one", async () => {
    const now = new Date("2026-10-22T10:00:30.000Z");
    const results = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      results.push(await consumeRateLimit(rule, "203.0.113.7", now));
    }
    expect(results.map((result) => result.allowed)).toEqual([true, true, true, true, true, false]);
    expect(results[5]).toMatchObject({ count: 6, retryAfterSeconds: 30 });

    const nextWindow = await consumeRateLimit(
      rule,
      "203.0.113.7",
      new Date("2026-10-22T10:01:00.000Z"),
    );
    expect(nextWindow).toMatchObject({ allowed: true, count: 1 });
  });

  it("stays exact under concurrency and stores only hashed keys", async () => {
    const now = new Date("2026-10-22T11:00:00.000Z");
    const results = await Promise.all(
      Array.from({ length: 20 }, () => consumeRateLimit(rule, "Person@Example.com", now)),
    );
    expect(results.map((result) => result.count).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(5);

    const rows = await prisma.rateLimitBucket.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe(rateLimitKey(rule, "person@example.com"));
    expect(rows[0].key).not.toMatch(/person|example/i);
  });

  it("throws 429 RATE_LIMITED with a retry delay, and the route sends Retry-After", async () => {
    for (let attempt = 0; attempt < rule.limit; attempt += 1) {
      await enforceRateLimits([{ rule, subject: "198.51.100.1" }]);
    }
    const error = await enforceRateLimits([{ rule, subject: "198.51.100.1" }]).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "RATE_LIMITED", status: 429 });
    expect((error as AppError).retryAfterSeconds).toBeGreaterThan(0);

    const send = () =>
      forgotPassword(
        new Request("http://localhost:3000/api/v1/auth/forgot-password", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "192.0.2.44, 10.0.0.1",
          },
          body: JSON.stringify({ email: "nobody@example.com" }),
        }),
      );
    for (let attempt = 0; attempt < RATE_LIMITS.emailRequest.limit; attempt += 1) {
      expect((await send()).status).toBe(202);
    }
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await limited.json()).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." },
    });
  });

  it("honours RATE_LIMIT_DISABLED outside production only", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "1");
    for (let attempt = 0; attempt < rule.limit + 3; attempt += 1) {
      await enforceRateLimits([{ rule, subject: "disabled" }]);
    }
    expect(await prisma.rateLimitBucket.count()).toBe(0);

    vi.stubEnv("NODE_ENV", "production");
    for (let attempt = 0; attempt < rule.limit; attempt += 1) {
      await enforceRateLimits([{ rule, subject: "production" }]);
    }
    await expect(enforceRateLimits([{ rule, subject: "production" }])).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("fails open and logs when the counter table cannot be reached", async () => {
    vi.spyOn(prisma, "$queryRaw").mockRejectedValueOnce(new Error("connection lost"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(enforceRateLimits([{ rule, subject: "flaky" }])).resolves.toBeUndefined();
    expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({
      event: "unexpected_server_error",
      route: "rate-limit:it-test",
    });
  });
});
