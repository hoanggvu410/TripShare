// @vitest-environment node
// POST /api/v1/plan-drafts (AI-01, plan 29 §6.3). Unit test: the real session, body, origin and
// rate-limit code runs against a mocked Prisma client; the community service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { auth, prisma, generatePlanDraft, getAiProvider, streamPlanDraft } = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    rateLimitBucket: { deleteMany: vi.fn() },
  },
  generatePlanDraft: vi.fn(),
  getAiProvider: vi.fn(),
  streamPlanDraft: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
}));
vi.mock("@/modules/community/server", () => ({
  generatePlanDraft,
  getAiProvider,
  streamPlanDraft,
}));

import { maxDuration, POST } from "@/app/api/v1/plan-drafts/route";
import { rateLimitKey, RATE_LIMITS } from "@/shared/http/rate-limit";

const ORIGIN = "https://tripshare.example";
const BODY = {
  destination: "Đà Lạt",
  days: 2,
  interests: ["nature"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
};
const PROVIDER = { generateJson: vi.fn(), streamChat: vi.fn() };
const DRAFT = { title: "Draft", destination: "Đà Lạt", durationDays: 2 };

function post(body: unknown = BODY, origin: string | null = ORIGIN, accept?: string): Request {
  return new Request(`${ORIGIN}/api/v1/plan-drafts`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(origin ? { origin } : {}),
      ...(accept ? { accept } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Keys passed to the rate-limit upsert, in order. */
function countedKeys(): string[] {
  return prisma.$queryRaw.mock.calls.map((call) => String(call[1]));
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no bucket cleanup
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
  prisma.$queryRaw.mockResolvedValue([{ count: 1 }]);
  getAiProvider.mockReturnValue(PROVIDER);
  generatePlanDraft.mockResolvedValue(DRAFT);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const mock of [
    auth,
    prisma.user.findUnique,
    prisma.$queryRaw,
    generatePlanDraft,
    getAiProvider,
    streamPlanDraft,
  ]) {
    mock.mockReset();
  }
});

describe("POST /api/v1/plan-drafts with the progress stream (plan 36 G4)", () => {
  const NDJSON = "application/x-ndjson, application/json";

  it("streams NDJSON after the same checks and counts, without the JSON path", async () => {
    streamPlanDraft.mockReturnValue(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"type":"destination"}\n'));
          controller.close();
        },
      }),
    );
    const response = await POST(post(BODY, ORIGIN, NDJSON));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe('{"type":"destination"}\n');
    expect(streamPlanDraft).toHaveBeenCalledWith("user-1", { ...BODY, note: undefined }, PROVIDER);
    expect(generatePlanDraft).not.toHaveBeenCalled();
    expect(countedKeys()).toHaveLength(3);
  });

  it("answers errors before the draft starts as JSON, even when the stream was asked for", async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ count: 6 }]).mockResolvedValueOnce([{ count: 6 }]);
    const response = await POST(post(BODY, ORIGIN, NDJSON));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).not.toBeNull();
    expect((await response.json()).error.code).toBe("RATE_LIMITED");
    expect(streamPlanDraft).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/plan-drafts", () => {
  it("allows 300 s for two AI calls plus Photon", () => {
    expect(maxDuration).toBe(300);
  });

  it("200: counts user/hour, user/day and global/day once, then generates with the provider", async () => {
    const response = await POST(post({ ...BODY, destination: "  Đà Lạt  " }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(DRAFT);

    expect(countedKeys()).toEqual([
      rateLimitKey(RATE_LIMITS.planDraftHour, "user-1"),
      rateLimitKey(RATE_LIMITS.planDraftDay, "user-1"),
      rateLimitKey(RATE_LIMITS.planDraftGlobalDay, "global"),
    ]);
    expect(generatePlanDraft).toHaveBeenCalledTimes(1);
    expect(generatePlanDraft).toHaveBeenCalledWith(
      "user-1",
      { ...BODY, destination: "Đà Lạt", note: undefined },
      PROVIDER,
    );
    // Limits are counted before any upstream (Photon/AI) work starts.
    expect(prisma.$queryRaw.mock.invocationCallOrder.at(-1)).toBeLessThan(
      generatePlanDraft.mock.invocationCallOrder[0],
    );
  });

  it("401 AUTH_REQUIRED without a session; nothing counted or generated", async () => {
    auth.mockResolvedValue(null);
    const response = await POST(post());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "AUTH_REQUIRED", message: "Authentication is required." },
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("403 ACCOUNT_DISABLED for a user who is not ACTIVE", async () => {
    for (const status of ["BANNED", "DELETED"]) {
      prisma.user.findUnique.mockResolvedValueOnce({ id: "user-1", status });
      const response = await POST(post());
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    }
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("403 INVALID_ORIGIN for a cross-site or missing Origin, before auth", async () => {
    for (const origin of ["https://evil.example", null]) {
      const response = await POST(post(BODY, origin));
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("INVALID_ORIGIN");
    }
    expect(auth).not.toHaveBeenCalled();
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("400 for an invalid body; nothing counted", async () => {
    const invalid: unknown[] = [
      { ...BODY, days: 8 },
      { ...BODY, days: 0 },
      { ...BODY, interests: [] },
      { ...BODY, interests: ["nature", "food", "cafe", "beach", "history", "culture"] },
      { ...BODY, interests: ["nature", "nature"] },
      { ...BODY, interests: ["skiing"] },
      { ...BODY, destination: "x" },
      { ...BODY, note: "n".repeat(501) },
      { ...BODY, extra: true },
    ];
    for (const body of invalid) {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    }
    const malformed = await POST(post("{not json"));
    expect(malformed.status).toBe(400);
    expect((await malformed.json()).error.code).toBe("INVALID_JSON");
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("429 RATE_LIMITED with Retry-After when a user limit is exceeded; global not counted", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ count: 6 }]) // user/hour over 5
      .mockResolvedValueOnce([{ count: 6 }]); // user/day
    const response = await POST(post());
    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe("RATE_LIMITED");
    const retryAfter = Number(response.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(24 * 60 * 60);
    expect(generatePlanDraft).not.toHaveBeenCalled();
    // V1 M1: a request blocked by the user's own limit never touches the global counter.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("429 from the global daily limit alone", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ count: 1 }])
      .mockResolvedValueOnce([{ count: 1 }])
      .mockResolvedValueOnce([{ count: 101 }]);
    const response = await POST(post());
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("503 AI_UNAVAILABLE without AI_API_KEY, before any limit is counted", async () => {
    getAiProvider.mockImplementation(() => {
      throw new AppError({ code: "AI_UNAVAILABLE", message: "Unavailable.", status: 503 });
    });
    const response = await POST(post());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("AI_UNAVAILABLE");
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(generatePlanDraft).not.toHaveBeenCalled();
  });

  it("passes service errors through the envelope (422, 502, 503)", async () => {
    for (const [code, status] of [
      ["DESTINATION_NOT_FOUND", 422],
      ["AI_DRAFT_FAILED", 502],
      ["GEOCODING_UNAVAILABLE", 503],
    ] as const) {
      generatePlanDraft.mockRejectedValueOnce(new AppError({ code, message: code, status }));
      const response = await POST(post());
      expect(response.status).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
  });
});
