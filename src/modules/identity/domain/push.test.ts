import { describe, expect, it } from "vitest";

import type { NotificationDto } from "@/modules/identity/domain/notification";
import {
  buildPushPayload,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
} from "@/modules/identity/domain/push";

const P256DH =
  "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";

describe("push subscription input", () => {
  it("accepts what PushSubscription.toJSON() gives plus the language", () => {
    const input = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc:def",
      expirationTime: null,
      keys: { p256dh: P256DH, auth: "tBHItJI5svbpez7KI4CCXg" },
      locale: "vi",
    };
    expect(pushSubscriptionSchema.safeParse(input).success).toBe(true);
  });

  it("refuses http endpoints, odd keys and unknown languages", () => {
    const base = {
      endpoint: "https://push.example/1",
      keys: { p256dh: P256DH, auth: "tBHItJI5svbpez7KI4CCXg" },
      locale: "en",
    };
    expect(
      pushSubscriptionSchema.safeParse({ ...base, endpoint: "http://push.example/1" }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({ ...base, keys: { p256dh: "short", auth: "x" } }).success,
    ).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ ...base, locale: "fr" }).success).toBe(false);
    expect(pushUnsubscribeSchema.safeParse({ endpoint: "javascript:alert(1)" }).success).toBe(
      false,
    );
  });
});

describe("buildPushPayload", () => {
  const notification = {
    id: "n1",
    type: "PAYMENT_REMINDER",
    tripId: "t1",
    tripName: "Đà Lạt",
    actorName: "Mai",
    data: { amount: "120000", currency: "VND" },
    read: false,
    createdAt: "2026-12-23T00:00:00.000Z",
  } as NotificationDto;

  it("uses the bell's sentence in the device language and links the expenses page", () => {
    const en = buildPushPayload(notification, "en");
    expect(en).toMatchObject({ title: "Đà Lạt", url: "/trips/t1/expenses", tag: "tripshare-n1" });
    expect(en.body).toContain("Mai");
    expect(en.body).toContain("120,000");
    const vi = buildPushPayload(notification, "vi");
    expect(vi.body).not.toBe(en.body);
    expect(vi.body).toContain("120.000");
  });

  it("names TripShare when there is no trip", () => {
    const comment = {
      ...notification,
      type: "PUBLIC_PLAN_COMMENTED",
      tripId: null,
      tripName: null,
      data: { publicPlanId: "p1", planTitle: "Hội An" },
    } as unknown as NotificationDto;
    const payload = buildPushPayload(comment, "en");
    expect(payload.title).toBe("TripShare");
    expect(payload.url).toBe("/plans/p1#comments-heading");
  });
});
