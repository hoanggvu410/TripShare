import { describe, expect, it } from "vitest";

import type { NotificationDto } from "@/modules/identity/domain/notification";
import { notificationMessages } from "@/modules/identity/domain/notification-messages";
import { describeNotification } from "@/modules/identity/domain/notification-text";

const base = {
  id: "n1",
  tripId: "t1",
  tripName: "Hà Giang",
  actorName: "An",
  read: false,
  createdAt: "2026-12-14T08:00:00.000Z",
};

const samples: NotificationDto[] = [
  { ...base, type: "MEMBER_JOINED", data: {} },
  {
    ...base,
    type: "EXPENSE_SPLIT_ADDED",
    data: { expenseId: "e1", description: "Bún chả", amount: "150000", currency: "VND" },
  },
  {
    ...base,
    type: "SETTLEMENT_MARKED_PAID",
    data: { amount: "50000", currency: "VND", by: "payer" },
  },
  {
    ...base,
    type: "SETTLEMENT_MARKED_PAID",
    data: { amount: "50000", currency: "VND", by: "receiver" },
  },
  { ...base, type: "CHECKLIST_ASSIGNED", data: { itemId: "i1", text: "Áo mưa" } },
  { ...base, actorName: null, type: "OWNERSHIP_TRANSFERRED", data: {} },
  {
    ...base,
    tripId: null,
    tripName: null,
    type: "PUBLIC_PLAN_COMMENTED",
    data: { publicPlanId: "p1", planTitle: "Sa Pa 3 ngày" },
  },
];

describe("describeNotification PUBLIC_PLAN_REMOVED (L14c)", () => {
  const removed: NotificationDto = {
    ...base,
    actorName: null,
    type: "PUBLIC_PLAN_REMOVED",
    data: { publicPlanId: "p1", planTitle: "Sa Pa 3 ngày" },
  };

  it("names the plan in both languages without an actor", () => {
    expect(describeNotification(removed, notificationMessages.en, "en")).toBe(
      "Your plan “Sa Pa 3 ngày” was removed from Explore after a review of reports. It cannot be shared again.",
    );
    expect(describeNotification(removed, notificationMessages.vi, "vi")).toBe(
      "Lịch trình “Sa Pa 3 ngày” của bạn đã bị gỡ khỏi Khám phá sau khi xem xét báo cáo. Bạn không thể chia sẻ lại lịch trình này.",
    );
  });
});

describe("describeNotification", () => {
  it("writes every type in English", () => {
    expect(samples.map((n) => describeNotification(n, notificationMessages.en, "en"))).toEqual([
      "An joined Hà Giang.",
      "An added “Bún chả” in Hà Giang. Your share: 150,000 ₫.",
      "An marked 50,000 ₫ as paid to you in Hà Giang.",
      "An confirmed getting your 50,000 ₫ in Hà Giang.",
      "An asked you to take care of “Áo mưa” in Hà Giang.",
      "You are now the owner of Hà Giang: the previous owner deleted their account.",
      "An commented on your plan “Sa Pa 3 ngày”.",
    ]);
  });

  it("writes every type in Vietnamese", () => {
    expect(samples.map((n) => describeNotification(n, notificationMessages.vi, "vi"))).toEqual([
      "An đã tham gia Hà Giang.",
      "An đã thêm khoản chi “Bún chả” trong Hà Giang. Phần của bạn: 150.000 ₫.",
      "An đã đánh dấu đã trả bạn 50.000 ₫ trong Hà Giang.",
      "An đã xác nhận nhận được 50.000 ₫ của bạn trong Hà Giang.",
      "An đã giao cho bạn việc “Áo mưa” trong Hà Giang.",
      "Bạn giờ là chủ chuyến đi Hà Giang: chủ cũ đã xóa tài khoản.",
      "An đã bình luận về lịch trình “Sa Pa 3 ngày” của bạn.",
    ]);
  });

  it("falls back when the actor or the trip is gone", () => {
    const orphan: NotificationDto = {
      ...base,
      actorName: null,
      tripName: null,
      type: "MEMBER_JOINED",
      data: {},
    };
    expect(describeNotification(orphan, notificationMessages.en, "en")).toBe(
      "A former member joined a trip.",
    );
    expect(describeNotification(orphan, notificationMessages.vi, "vi")).toBe(
      "Một thành viên cũ đã tham gia một chuyến đi.",
    );
  });
});
