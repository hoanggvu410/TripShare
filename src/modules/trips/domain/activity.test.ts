import { describe, expect, it } from "vitest";

import {
  ACTIVITY_SNIPPET_MAX,
  activitySnippet,
  isActivityKind,
  parseActivityData,
} from "@/modules/trips/domain/activity";

describe("trip activity domain", () => {
  it("checks the snapshot of each kind", () => {
    expect(
      parseActivityData("EXPENSE_ADDED", {
        expenseId: "e1",
        description: "Hải sản",
        amount: "450000",
        currency: "VND",
      }),
    ).not.toBeNull();
    expect(parseActivityData("EXPENSE_ADDED", { expenseId: "e1" })).toBeNull();
    expect(parseActivityData("MEMBER_REMOVED", { userId: "u1", name: "An" })).toBeNull();
    expect(
      parseActivityData("BOOKING_ADDED", { bookingId: "b", title: "x", kind: "boat" }),
    ).toBeNull();
  });

  it("knows its kinds", () => {
    expect(isActivityKind("POLL_CREATED")).toBe(true);
    expect(isActivityKind("DROP_TABLE")).toBe(false);
  });

  it("shortens free text to one line", () => {
    expect(activitySnippet("  Ăn   tối\nbiển ")).toBe("Ăn tối biển");
    const long = activitySnippet("a".repeat(200));
    expect(long).toHaveLength(ACTIVITY_SNIPPET_MAX);
    expect(long.endsWith("…")).toBe(true);
  });
});
