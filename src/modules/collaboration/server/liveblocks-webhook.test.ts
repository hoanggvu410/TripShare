import { createHmac, randomBytes } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

const { sync } = vi.hoisted(() => ({ sync: vi.fn().mockResolvedValue({ tripId: "trip-1" }) }));
vi.mock("@/modules/planning/server", () => ({ syncItinerary: sync }));

import { POST } from "@/app/api/v1/liveblocks/webhook/route";
import { AppError } from "@/shared/http/errors";

const previousSecret = process.env.LIVEBLOCKS_WEBHOOK_SECRET;

function signedRequest(roomId: string, validSignature = true) {
  const secretBytes = randomBytes(32);
  process.env.LIVEBLOCKS_WEBHOOK_SECRET = `whsec_${secretBytes.toString("base64")}`;
  const id = crypto.randomUUID();
  const timestamp = Math.floor(Date.now() / 1_000).toString();
  const body = JSON.stringify({
    type: "ydocUpdated",
    data: { projectId: "test-project", roomId, updatedAt: new Date().toISOString() },
  });
  const digest = createHmac("sha256", secretBytes)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return new Request("http://localhost/api/v1/liveblocks/webhook", {
    method: "POST",
    headers: {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${validSignature ? digest : "invalid"}`,
    },
    body,
  });
}

afterEach(() => {
  if (previousSecret === undefined) delete process.env.LIVEBLOCKS_WEBHOOK_SECRET;
  else process.env.LIVEBLOCKS_WEBHOOK_SECRET = previousSecret;
  sync.mockClear();
});

describe("M4 Liveblocks webhook route", () => {
  it("accepts a verified canonical room event and syncs from provider state", async () => {
    const response = await POST(signedRequest("trip:trip-1"));
    expect(response.status).toBe(204);
    expect(sync).toHaveBeenCalledExactlyOnceWith("trip-1");
  });

  it("rejects invalid signatures without syncing", async () => {
    expect((await POST(signedRequest("trip:trip-1", false))).status).toBeGreaterThanOrEqual(400);
    expect(sync).not.toHaveBeenCalled();
  });

  it("acknowledges rooms this database does not own so Liveblocks stops retrying", async () => {
    expect((await POST(signedRequest("trip:trip-1:quarantine"))).status).toBe(204);
    expect((await POST(signedRequest("other-room"))).status).toBe(204);
    expect(sync).not.toHaveBeenCalled();

    sync.mockRejectedValueOnce(
      new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 }),
    );
    expect((await POST(signedRequest("trip:dev-only-trip"))).status).toBe(204);
    expect(sync).toHaveBeenCalledExactlyOnceWith("dev-only-trip");
  });

  it("still fails on other sync errors so Liveblocks retries", async () => {
    sync.mockRejectedValueOnce(
      new AppError({ code: "SYNC_UNAVAILABLE", message: "Try later.", status: 503 }),
    );
    expect((await POST(signedRequest("trip:trip-1"))).status).toBe(503);
  });
});
