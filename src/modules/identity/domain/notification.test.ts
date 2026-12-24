import { describe, expect, it } from "vitest";

import {
  markNotificationsReadSchema,
  NOTIFICATION_SNIPPET_MAX,
  notificationHref,
  type NotificationDto,
  notificationSnippet,
  parseNotificationData,
} from "@/modules/identity/domain/notification";

const base = {
  id: "n1",
  tripId: "trip 1",
  tripName: "Hà Giang",
  actorName: "An",
  read: false,
  createdAt: "2026-12-14T08:00:00.000Z",
};

describe("notification domain", () => {
  it("keeps short text and cuts long text with an ellipsis", () => {
    expect(notificationSnippet("  Bún   chả \n Hà Nội ")).toBe("Bún chả Hà Nội");
    const cut = notificationSnippet("x".repeat(200));
    expect(cut).toHaveLength(NOTIFICATION_SNIPPET_MAX);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("accepts the data of each type and rejects anything else", () => {
    expect(parseNotificationData("MEMBER_JOINED", {})).toEqual({});
    expect(
      parseNotificationData("EXPENSE_SPLIT_ADDED", {
        expenseId: "e1",
        description: "Dinner",
        amount: "150000",
        currency: "VND",
      }),
    ).not.toBeNull();
    expect(
      parseNotificationData("SETTLEMENT_MARKED_PAID", {
        amount: "12.50",
        currency: "USD",
        by: "receiver",
      }),
    ).not.toBeNull();
    expect(parseNotificationData("MEMBER_JOINED", { extra: 1 })).toBeNull();
    expect(
      parseNotificationData("SETTLEMENT_MARKED_PAID", { amount: "-1", currency: "VND", by: "x" }),
    ).toBeNull();
    expect(parseNotificationData("CHECKLIST_ASSIGNED", null)).toBeNull();
  });

  it("links each type to the page it is about", () => {
    const href = (notification: NotificationDto) => notificationHref(notification);
    expect(href({ ...base, type: "MEMBER_JOINED", data: {} })).toBe("/trips/trip%201/members");
    expect(
      href({
        ...base,
        type: "EXPENSE_SPLIT_ADDED",
        data: { expenseId: "e1", description: "x", amount: "1", currency: "VND" },
      }),
    ).toBe("/trips/trip%201/expenses");
    expect(
      href({
        ...base,
        type: "SETTLEMENT_MARKED_PAID",
        data: { amount: "1", currency: "VND", by: "payer" },
      }),
    ).toBe("/trips/trip%201/expenses");
    expect(href({ ...base, type: "CHECKLIST_ASSIGNED", data: { itemId: "i", text: "x" } })).toBe(
      "/trips/trip%201",
    );
    expect(href({ ...base, type: "OWNERSHIP_TRANSFERRED", data: {} })).toBe("/trips/trip%201");
    expect(
      href({
        ...base,
        tripId: null,
        tripName: null,
        type: "PUBLIC_PLAN_COMMENTED",
        data: { publicPlanId: "p1", planTitle: "Sa Pa" },
      }),
    ).toBe("/plans/p1#comments-heading");
    expect(href({ ...base, tripId: null, type: "MEMBER_JOINED", data: {} })).toBe("/trips");
    // L14c: the author goes to the trip, where the publication section explains the removal.
    expect(
      href({
        ...base,
        actorName: null,
        type: "PUBLIC_PLAN_REMOVED",
        data: { publicPlanId: "p1", planTitle: "Sa Pa" },
      }),
    ).toBe("/trips/trip%201");
  });

  it("marks some ids or everything, nothing else", () => {
    expect(markNotificationsReadSchema.safeParse({ ids: ["a"] }).success).toBe(true);
    expect(markNotificationsReadSchema.safeParse({ all: true }).success).toBe(true);
    expect(markNotificationsReadSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(markNotificationsReadSchema.safeParse({ all: false }).success).toBe(false);
    expect(markNotificationsReadSchema.safeParse({ ids: ["a"], all: true }).success).toBe(false);
  });
});
