// @vitest-environment node
// GET/PUT /api/v1/trips/[tripId]/budget. The real session code runs against a mocked Prisma client;
// the expenses service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { auth, prisma, getTripBudget, setTripBudget } = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: { user: { findUnique: vi.fn() } },
  getTripBudget: vi.fn(),
  setTripBudget: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
}));
vi.mock("@/modules/expenses/server", () => ({ getTripBudget, setTripBudget }));

import { GET, PUT } from "@/app/api/v1/trips/[tripId]/budget/route";

const context = { params: Promise.resolve({ tripId: "trip-1" }) };
const url = "https://tripshare.example/api/v1/trips/trip-1/budget";

// Tạo request PUT cùng nguồn với body JSON.
function put(body: unknown) {
  return new Request(url, {
    method: "PUT",
    headers: { "content-type": "application/json", origin: "https://tripshare.example" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("/api/v1/trips/[tripId]/budget", () => {
  it("needs a session", async () => {
    auth.mockResolvedValue(null);
    expect((await GET(new Request(url), context)).status).toBe(401);
    expect(getTripBudget).not.toHaveBeenCalled();
  });

  it("reads the budget, never cached", async () => {
    getTripBudget.mockResolvedValue({ amount: "5000000" });
    const response = await GET(new Request(url), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ amount: "5000000" });
    expect(getTripBudget).toHaveBeenCalledWith("user-1", "trip-1");
  });

  it("sets and clears the budget", async () => {
    setTripBudget.mockResolvedValue({ amount: "5000000" });
    expect((await PUT(put({ amount: "5000000" }), context)).status).toBe(200);
    expect(setTripBudget).toHaveBeenCalledWith("user-1", "trip-1", "5000000");
    setTripBudget.mockResolvedValue({ amount: null });
    expect((await PUT(put({ amount: null }), context)).status).toBe(200);
    expect(setTripBudget).toHaveBeenLastCalledWith("user-1", "trip-1", null);
  });

  it("rejects a bad amount and a cross-site request", async () => {
    expect((await PUT(put({ amount: "-5" }), context)).status).toBe(400);
    const crossSite = new Request(url, {
      method: "PUT",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ amount: "1" }),
    });
    expect((await PUT(crossSite, context)).status).toBe(403);
    expect(setTripBudget).not.toHaveBeenCalled();
  });

  it("passes on the owner-only refusal", async () => {
    setTripBudget.mockRejectedValue(
      new AppError({ code: "FORBIDDEN", message: "Only the owner.", status: 403 }),
    );
    expect((await PUT(put({ amount: "1" }), context)).status).toBe(403);
  });
});
