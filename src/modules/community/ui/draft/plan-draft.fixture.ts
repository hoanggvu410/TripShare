// Typed test fixture for the frozen PlanDraftDto (plan 29 §6.1). Used by component tests only.
import type { PlanDraftDto, PlanDraftRequest } from "@/modules/community/domain/plan-draft";

export const planDraftRequestFixture: PlanDraftRequest = {
  destination: "Hội An",
  days: 2,
  interests: ["food", "history", "beach"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
  note: undefined,
  language: "en",
};

export const planDraftFixture: PlanDraftDto = {
  title: "2 ngày Hội An: phố cổ và ẩm thực",
  destination: "Hội An, Quảng Nam, Việt Nam",
  durationDays: 2,
  snapshot: {
    schemaVersion: 1,
    notes: "Hai ngày chậm rãi ở phố cổ.\n• Mang theo tiền mặt\n• Đi sớm để tránh nắng",
    places: [
      {
        key: "place_1",
        name: "Chùa Cầu",
        address: "Nguyễn Thị Minh Khai, Hội An",
        latitude: 15.8771,
        longitude: 108.3263,
        category: "landmark",
      },
      {
        key: "place_2",
        name: "Bánh mì Phượng",
        address: "2B Phan Châu Trinh, Hội An",
        latitude: 15.8789,
        longitude: 108.3301,
        category: "restaurant",
      },
      {
        key: "place_3",
        name: "Hội quán Phúc Kiến",
        address: null,
        latitude: 15.8776,
        longitude: 108.3307,
        category: null,
      },
    ],
    days: [
      {
        dayIndex: 1,
        notes: "Phố cổ và sông Hoài",
        items: [
          {
            placeKey: "place_1",
            order: 0,
            startTime: "08:30",
            notes: "Biểu tượng của phố cổ. Khoảng 45 phút.",
          },
          {
            placeKey: "place_2",
            order: 1,
            startTime: "11:30",
            notes: "Bánh mì nổi tiếng. Khoảng 30 phút.",
          },
          { placeKey: "place_3", order: 2, startTime: null, notes: "Khoảng 40 phút." },
        ],
      },
      { dayIndex: 2, notes: "Biển An Bàng", items: [] },
    ],
  },
  dropped: [
    { dayIndex: 2, name: "Rừng dừa Bảy Mẫu", reason: "TOO_FAR" },
    { dayIndex: 2, name: "Quán Không Tên", reason: "NOT_FOUND" },
  ],
  emptyDays: [2],
  interestCoverage: { food: 1, history: 2, beach: 0 },
  generatedAt: "2026-10-25T08:00:00.000Z",
};

/** The same draft with nothing removed, every day filled and every interest covered. */
export const cleanPlanDraftFixture: PlanDraftDto = {
  ...planDraftFixture,
  durationDays: 1,
  snapshot: { ...planDraftFixture.snapshot, days: [planDraftFixture.snapshot.days[0]] },
  dropped: [],
  emptyDays: [],
  interestCoverage: { food: 1, history: 2 },
};
