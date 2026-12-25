// @vitest-environment node
// GET /api/v1/destinations/suggest (wave A, plan 30 §4.3). Unit test: the real session, query and
// rate-limit code runs against a mocked Prisma client; the planning service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DestinationSuggestionDto } from "@/modules/planning/domain/dto";
import { AppError } from "@/shared/http/errors";

const { auth, prisma, suggestDestinations } = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    rateLimitBucket: { deleteMany: vi.fn() },
  },
  suggestDestinations: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
}));
vi.mock("@/modules/planning/server", () => ({ suggestDestinations }));

import { GET } from "@/app/api/v1/destinations/suggest/route";
import { rateLimitKey, RATE_LIMITS } from "@/shared/http/rate-limit";

const ORIGIN = "https://tripshare.example";
const DA_LAT: DestinationSuggestionDto = {
  name: "Đà Lạt",
  label: "Đà Lạt · Lâm Đồng, Việt Nam",
  countryCode: "VN",
  latitude: 11.9402416,
  longitude: 108.4375758,
  extent: null,
  kind: "city",
};

function get(query: string | null): Request {
  const search = query === null ? "" : `?${new URLSearchParams({ q: query }).toString()}`;
  return new Request(`${ORIGIN}/api/v1/destinations/suggest${search}`);
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no bucket cleanup
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
  prisma.$queryRaw.mockResolvedValue([{ count: 1 }]);
  suggestDestinations.mockResolvedValue([DA_LAT]);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const mock of [auth, prisma.user.findUnique, prisma.$queryRaw, suggestDestinations]) {
    mock.mockReset();
  }
});

describe("GET /api/v1/destinations/suggest", () => {
  it("200 { results }: counts the per-user rule once, then asks the service with the trimmed q", async () => {
    const response = await GET(get("  Đà Lạt "));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [DA_LAT] });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(String(prisma.$queryRaw.mock.calls[0][1])).toBe(
      rateLimitKey(RATE_LIMITS.destinationSuggest, "user-1"),
    );
    expect(suggestDestinations).toHaveBeenCalledExactlyOnceWith("Đà Lạt");
    // Counted before any upstream (Photon) work.
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      suggestDestinations.mock.invocationCallOrder[0],
    );
  });

  it("200 with an empty list when nothing matches", async () => {
    suggestDestinations.mockResolvedValueOnce([]);
    const response = await GET(get("zzzz"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [] });
  });

  it("401 AUTH_REQUIRED without a session; nothing counted or looked up", async () => {
    auth.mockResolvedValue(null);
    const response = await GET(get("Hà Giang"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "AUTH_REQUIRED", message: "Authentication is required." },
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(suggestDestinations).not.toHaveBeenCalled();
  });

  it("403 ACCOUNT_DISABLED for a user who is not ACTIVE", async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ id: "user-1", status: "BANNED" });
    const response = await GET(get("Hà Giang"));
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    expect(suggestDestinations).not.toHaveBeenCalled();
  });

  it("429 RATE_LIMITED with Retry-After over 60 requests a minute", async () => {
    expect(RATE_LIMITS.destinationSuggest).toMatchObject({ limit: 60, windowSeconds: 60 });
    prisma.$queryRaw.mockResolvedValueOnce([{ count: 61 }]);
    const response = await GET(get("Hà Giang"));
    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe("RATE_LIMITED");
    const retryAfter = Number(response.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(suggestDestinations).not.toHaveBeenCalled();
  });

  it("400 VALIDATION_ERROR for a missing, too short or too long q", async () => {
    for (const query of [null, "", " a ", "x".repeat(81)]) {
      const response = await GET(get(query));
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    }
    expect(suggestDestinations).not.toHaveBeenCalled();
  });

  it("accepts q of exactly 2 and 80 characters", async () => {
    for (const query of ["HN", "x".repeat(80)]) {
      expect((await GET(get(query))).status).toBe(200);
    }
    expect(suggestDestinations).toHaveBeenCalledTimes(2);
  });

  it("503 GEOCODING_UNAVAILABLE when Photon fails", async () => {
    suggestDestinations.mockRejectedValueOnce(
      new AppError({
        code: "GEOCODING_UNAVAILABLE",
        message: "Place search is temporarily unavailable.",
        status: 503,
      }),
    );
    const response = await GET(get("Hà Giang"));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("GEOCODING_UNAVAILABLE");
  });
});
