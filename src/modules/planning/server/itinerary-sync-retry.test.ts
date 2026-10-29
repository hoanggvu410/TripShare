import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { transaction } = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/shared/db", () => ({ prisma: { $transaction: transaction } }));

import {
  prepareRealtimeConnect,
  syncItinerary,
} from "@/modules/planning/server/itinerary-sync-service";

afterEach(() => {
  vi.useRealTimers();
  transaction.mockReset();
});

describe("M4 itinerary sync retry policy", () => {
  it("retries the transaction from scratch up to four times", async () => {
    vi.useFakeTimers();
    transaction
      .mockRejectedValueOnce(new Error("temporary provider failure"))
      .mockRejectedValueOnce(new Error("temporary SQL failure"))
      .mockResolvedValueOnce({ tripId: "trip-1", dayCount: 2 });
    const result = syncItinerary("trip-1");
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ tripId: "trip-1", dayCount: 2 });
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it("does not retry a fail-closed calendar state", async () => {
    transaction.mockRejectedValueOnce(
      new AppError({ code: "UNAUTHORIZED_DATE_STATE", message: "Invalid calendar.", status: 409 }),
    );
    await expect(syncItinerary("trip-1")).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});

// The first $transaction is the read-only connect check; any later one is a full syncOnce.
describe("WA-A5 fast realtime connect policy", () => {
  it("skips the full sync when the check finds nothing to repair", async () => {
    transaction.mockResolvedValueOnce(null);
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({ path: "fast" });
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it("runs the full sync for a repair reason", async () => {
    transaction
      .mockResolvedValueOnce("date_pending")
      .mockResolvedValueOnce({ tripId: "trip-1", dayCount: 3 });
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({
      path: "full",
      reason: "date_pending",
    });
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  it("falls back to the full sync when the check itself fails", async () => {
    transaction
      .mockRejectedValueOnce(new Error("temporary provider failure"))
      .mockResolvedValueOnce({ tripId: "trip-1", dayCount: 3 });
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({
      path: "full",
      reason: "check_failed",
    });
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  it("throws access errors from the check without a sync", async () => {
    transaction.mockRejectedValueOnce(
      new AppError({ code: "FORBIDDEN", message: "No access.", status: 403 }),
    );
    await expect(prepareRealtimeConnect("trip-1", "user-1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it("propagates a fail-closed full sync instead of issuing credentials", async () => {
    transaction
      .mockResolvedValueOnce("date_mismatch")
      .mockRejectedValueOnce(
        new AppError({ code: "UNAUTHORIZED_DATE_STATE", message: "Invalid.", status: 409 }),
      );
    await expect(prepareRealtimeConnect("trip-1", "user-1")).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(transaction).toHaveBeenCalledTimes(2);
  });
});
