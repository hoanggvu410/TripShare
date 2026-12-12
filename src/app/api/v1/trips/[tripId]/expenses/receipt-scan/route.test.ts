// @vitest-environment node
// POST /api/v1/trips/[tripId]/expenses/receipt-scan. The real session, origin, body and rate-limit
// code runs against a mocked Prisma client; the community service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { auth, prisma, scanReceipt, getAiProvider } = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    rateLimitBucket: { deleteMany: vi.fn() },
  },
  scanReceipt: vi.fn(),
  getAiProvider: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
}));
vi.mock("@/modules/community/server", () => ({ scanReceipt, getAiProvider }));

import { maxDuration, POST } from "@/app/api/v1/trips/[tripId]/expenses/receipt-scan/route";
import { TRIP_PHOTO_MAX_BYTES } from "@/modules/trips/domain/photos";
import { rateLimitKey, RATE_LIMITS } from "@/shared/http/rate-limit";

const ORIGIN = "https://tripshare.example";
const PROVIDER = { generateJson: vi.fn(), streamChat: vi.fn() };
const RESULT = {
  amount: "85000",
  receiptCurrency: "VND",
  currencyMatches: true,
  description: "Cộng Cà Phê",
  date: "2026-12-12",
  category: "Food",
};
const context = { params: Promise.resolve({ tripId: "trip-1" }) };

/** Tạo yêu cầu gửi ảnh hoá đơn. */
function post(
  body: Uint8Array<ArrayBuffer> = new Uint8Array([0xff, 0xd8, 0xff]),
  origin: string | null = ORIGIN,
) {
  return new Request(`${ORIGIN}/api/v1/trips/trip-1/expenses/receipt-scan`, {
    method: "POST",
    headers: { "content-type": "image/jpeg", ...(origin ? { origin } : {}) },
    body,
  });
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no bucket cleanup
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
  prisma.$queryRaw.mockResolvedValue([{ count: 1 }]);
  getAiProvider.mockReturnValue(PROVIDER);
  scanReceipt.mockResolvedValue(RESULT);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const mock of [auth, prisma.user.findUnique, prisma.$queryRaw, scanReceipt, getAiProvider]) {
    mock.mockReset();
  }
});

describe("POST /api/v1/trips/[tripId]/expenses/receipt-scan", () => {
  it("allows 300 s for two AI calls", () => {
    expect(maxDuration).toBe(300);
  });

  it("200: counts the three limits, then scans the bytes; never cached", async () => {
    const response = await POST(post(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(RESULT);
    expect(prisma.$queryRaw.mock.calls.map((call) => String(call[1]))).toEqual([
      rateLimitKey(RATE_LIMITS.receiptScanHour, "user-1"),
      rateLimitKey(RATE_LIMITS.receiptScanDay, "user-1"),
      rateLimitKey(RATE_LIMITS.receiptScanGlobalDay, "global"),
    ]);
    expect(scanReceipt).toHaveBeenCalledWith(
      "user-1",
      "trip-1",
      new Uint8Array([0xff, 0xd8, 0xff]),
      PROVIDER,
    );
  });

  it("403 INVALID_ORIGIN before auth", async () => {
    const response = await POST(post(undefined, "https://evil.example"), context);
    expect(response.status).toBe(403);
    expect(auth).not.toHaveBeenCalled();
    expect(scanReceipt).not.toHaveBeenCalled();
  });

  it("503 AI_UNAVAILABLE without a provider; nothing counted", async () => {
    getAiProvider.mockImplementation(() => {
      throw new AppError({ code: "AI_UNAVAILABLE", message: "off", status: 503 });
    });
    const response = await POST(post(), context);
    expect(response.status).toBe(503);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("429 once the user's hourly limit is used up; the AI is not called", async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ count: RATE_LIMITS.receiptScanHour.limit + 1 }]);
    const response = await POST(post(), context);
    expect(response.status).toBe(429);
    expect(scanReceipt).not.toHaveBeenCalled();
  });

  it("413 for a photo larger than a prepared trip photo", async () => {
    const response = await POST(post(new Uint8Array(TRIP_PHOTO_MAX_BYTES + 1)), context);
    expect(response.status).toBe(413);
    expect(scanReceipt).not.toHaveBeenCalled();
  });
});
