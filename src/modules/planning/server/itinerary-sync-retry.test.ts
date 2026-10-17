import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { transaction } = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/shared/db", () => ({ prisma: { $transaction: transaction } }));

import { syncItinerary } from "@/modules/planning/server/itinerary-sync-service";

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
