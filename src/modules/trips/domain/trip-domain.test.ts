import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  createEmptyPlanDocument,
  decodePlanDocument,
  PLAN_SCHEMA_VERSION,
} from "@/modules/collaboration/domain/yjs-document";
import { parseCalendarDate, serializeCalendarDate } from "@/shared/calendar/calendar-date";
import {
  createInviteToken,
  InviteTokenError,
  verifyInviteToken,
} from "@/modules/trips/server/invite-token";
import { canPerformTripAction } from "@/modules/trips/domain/permissions";
import {
  createTripSchema,
  updateTripCoverSchema,
  updateTripSchema,
} from "@/modules/trips/domain/validation";

const secret = "unit-test-trip-invite-secret-with-32-characters";

describe("M2 Trip domain", () => {
  it("round-trips calendar dates without timezone semantics", () => {
    expect(serializeCalendarDate(parseCalendarDate("2026-03-29"))).toBe("2026-03-29");
    expect(() => parseCalendarDate("2026-02-30")).toThrow();
  });

  it("validates required Trip input and date order", () => {
    expect(
      createTripSchema.safeParse({
        name: " ",
        destination: "Da Nang",
        startDate: "2026-06-10",
        endDate: "2026-06-13",
      }).success,
    ).toBe(false);
    expect(
      createTripSchema.safeParse({
        name: "Trip",
        destination: " ",
        startDate: "2026-06-10",
        endDate: "2026-06-13",
      }).success,
    ).toBe(false);
    expect(
      createTripSchema.safeParse({
        name: "Trip",
        destination: "Da Nang",
        startDate: "2026-06-14",
        endDate: "2026-06-13",
      }).success,
    ).toBe(false);
    expect(
      createTripSchema.parse({
        name: " Trip ",
        destination: " Da Nang ",
        startDate: "2026-06-10",
        endDate: "2026-06-13",
      }),
    ).toMatchObject({ name: "Trip", destination: "Da Nang", currency: "VND" });
  });

  it("rejects unknown and empty Trip patches", () => {
    expect(updateTripSchema.safeParse({}).success).toBe(false);
    expect(updateTripSchema.safeParse({ planMode: "VIEW" }).success).toBe(false);
  });

  it("signs, verifies, and expires generic invite tokens", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const created = createInviteToken("trip_1", secret, now, 60);
    expect(verifyInviteToken(created.token, secret, new Date("2026-01-01T00:00:59Z")).tripId).toBe(
      "trip_1",
    );
    expect(() =>
      verifyInviteToken(created.token, secret, new Date("2026-01-01T00:01:00Z")),
    ).toThrowError(expect.objectContaining({ reason: "expired" }));
  });

  it("rejects invalid signatures and wrong invite purposes", () => {
    const created = createInviteToken("trip_1", secret, new Date("2026-01-01T00:00:00Z"));
    expect(() => verifyInviteToken(`${created.token}x`, secret)).toThrow(InviteTokenError);
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        purpose: "password-reset",
        tripId: "trip_1",
        iat: 1,
        exp: 4_102_444_800,
      }),
    ).toString("base64url");
    const signature = createHmac("sha256", secret).update(payload).digest("base64url");
    expect(() => verifyInviteToken(`${payload}.${signature}`, secret)).toThrowError(
      expect.objectContaining({ reason: "invalid" }),
    );
  });

  it("enforces the Trip permission truth table", () => {
    expect(canPerformTripAction("OWNER", "delete")).toBe(true);
    expect(canPerformTripAction("OWNER", "leave")).toBe(false);
    expect(canPerformTripAction("MEMBER", "read")).toBe(true);
    expect(canPerformTripAction("MEMBER", "update")).toBe(false);
    expect(canPerformTripAction("MEMBER", "leave")).toBe(true);
    expect(canPerformTripAction(null, "read")).toBe(false);
  });

  it("creates a decodable canonical empty Yjs document", () => {
    const state = createEmptyPlanDocument();
    expect(state.byteLength).toBeGreaterThan(2);
    const root = decodePlanDocument(state).getMap("root");
    expect(root.get("schemaVersion")).toBe(PLAN_SCHEMA_VERSION);
    expect((root.get("days") as { length: number }).length).toBe(0);
  });

  it("accepts only a catalog cover key or null for the Trip cover (M9-F5)", () => {
    expect(updateTripCoverSchema.parse({ coverKey: "tropical-beach" })).toEqual({
      coverKey: "tropical-beach",
    });
    expect(updateTripCoverSchema.parse({ coverKey: null })).toEqual({ coverKey: null });
    for (const body of [
      {},
      { coverKey: "" },
      { coverKey: "unknown-cover" },
      { coverKey: "Beach-Tropical" },
      { coverKey: " tropical-beach" },
      { coverKey: 1 },
      { coverKey: "tropical-beach", name: "extra" },
    ]) {
      expect(updateTripCoverSchema.safeParse(body).success).toBe(false);
    }
  });
});
