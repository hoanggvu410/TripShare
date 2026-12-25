// @vitest-environment node
// GET /api/v1/trips/[tripId]/offline. The real session code runs against a mocked Prisma client;
// the planning service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { auth, prisma, getOfflineItinerary } = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: { user: { findUnique: vi.fn() } },
  getOfflineItinerary: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/modules/planning/server", () => ({ getOfflineItinerary }));

import { GET } from "@/app/api/v1/trips/[tripId]/offline/route";

const context = { params: Promise.resolve({ tripId: "trip-1" }) };
const request = () => new Request("https://tripshare.example/api/v1/trips/trip-1/offline");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("GET /api/v1/trips/[tripId]/offline", () => {
  it("needs a session", async () => {
    auth.mockResolvedValue(null);
    expect((await GET(request(), context)).status).toBe(401);
    expect(getOfflineItinerary).not.toHaveBeenCalled();
  });

  it("returns the itinerary for the caller, never cached", async () => {
    getOfflineItinerary.mockResolvedValue({ tripId: "trip-1", name: "Hà Giang", days: [] });
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ tripId: "trip-1", name: "Hà Giang", days: [] });
    expect(getOfflineItinerary).toHaveBeenCalledWith("user-1", "trip-1");
  });

  it("passes on a refusal for someone who is not a member", async () => {
    getOfflineItinerary.mockRejectedValue(
      new AppError({ code: "FORBIDDEN", message: "No access.", status: 403 }),
    );
    expect((await GET(request(), context)).status).toBe(403);
  });
});
