import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// M9 exit criterion 6: the login and place-search limits are wired where requests arrive, not
// only in the generic limiter (rate-limit.integration.test.ts). Removing either call must fail.

const { requireApiUser, searchPlaces } = vi.hoisted(() => ({
  requireApiUser: vi.fn(),
  searchPlaces: vi.fn(),
}));
vi.mock("@/modules/identity/session", () => ({ requireApiUser }));
vi.mock("@/modules/planning/server", () => ({ searchPlaces }));
// next-auth cannot load under Vitest (it imports "next/server"); a stand-in base class is enough
// because these tests check the error code that TripShare sets, not Auth.js itself.
vi.mock("next-auth", () => ({
  CredentialsSignin: class CredentialsSignin extends Error {
    code = "credentials";
  },
}));

import { GET as placeSearchRoute } from "@/app/api/v1/trips/[tripId]/place-search/route";
import { authorizeCredentials } from "@/modules/identity/server/credentials-authorize";
import { prisma } from "@/shared/db";
import { RATE_LIMITS } from "@/shared/http/rate-limit";

function loginHeaders(ip: string) {
  return new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` });
}

describe("M9-B2 rate limits on the login and place-search entry points", () => {
  beforeEach(async () => {
    await prisma.rateLimitBucket.deleteMany();
    // The integration config disables limits for other suites; this one exercises them.
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    requireApiUser.mockReset();
    searchPlaces.mockReset();
    searchPlaces.mockResolvedValue({ results: [] });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await prisma.rateLimitBucket.deleteMany();
  });

  it("stops password attempts for one email after the per-email limit", async () => {
    const credentials = { email: "Target@Example.com", password: "wrong-password-123" };
    for (let attempt = 0; attempt < RATE_LIMITS.loginByEmail.limit; attempt += 1) {
      // Unknown account: a normal failed sign-in, still counted.
      await expect(
        authorizeCredentials(credentials, loginHeaders(`198.51.100.${attempt + 1}`)),
      ).resolves.toBeNull();
    }
    // The limit follows the email (case-insensitive) even from a new IP.
    await expect(
      authorizeCredentials(
        { ...credentials, email: "target@example.com" },
        loginHeaders("198.51.100.200"),
      ),
    ).rejects.toMatchObject({ code: "rate_limited" });
    // Another email from the same IP is not affected by this email's limit.
    await expect(
      authorizeCredentials(
        { email: "someone-else@example.com", password: "wrong-password-123" },
        loginHeaders("198.51.100.200"),
      ),
    ).resolves.toBeNull();
  });

  it("stops password attempts from one IP after the per-IP limit", async () => {
    const headers = loginHeaders("203.0.113.9");
    for (let attempt = 0; attempt < RATE_LIMITS.loginByIp.limit; attempt += 1) {
      await expect(
        authorizeCredentials(
          { email: `spray-${attempt}@example.com`, password: "wrong-password-123" },
          headers,
        ),
      ).resolves.toBeNull();
    }
    await expect(
      authorizeCredentials(
        { email: "spray-last@example.com", password: "wrong-password-123" },
        headers,
      ),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("answers 429 with Retry-After once a user exceeds the place-search limit", async () => {
    const search = () =>
      placeSearchRoute(
        new Request("http://localhost/api/v1/trips/trip-1/place-search?q=My%20Khe"),
        { params: Promise.resolve({ tripId: "trip-1" }) },
      );

    requireApiUser.mockResolvedValue({ id: "user-limited" });
    for (let attempt = 0; attempt < RATE_LIMITS.placeSearch.limit; attempt += 1) {
      expect((await search()).status).toBe(200);
    }
    const limited = await search();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await limited.json()).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." },
    });
    expect(searchPlaces).toHaveBeenCalledTimes(RATE_LIMITS.placeSearch.limit);

    // The limit is per user: someone else in the same minute still gets results.
    requireApiUser.mockResolvedValue({ id: "user-other" });
    expect((await search()).status).toBe(200);
  });
});
