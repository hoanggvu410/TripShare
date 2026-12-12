import { describe, expect, it } from "vitest";

import { buildItineraryText } from "@/modules/planning/domain/itinerary-text";

const labels = {
  day: (index: number) => `Ngày ${index}`,
  dayNotes: "Ghi chú",
  empty: "Chưa có điểm nào.",
  link: "Xem trên TripShare",
};

describe("buildItineraryText", () => {
  it("lists days with stops or notes, times first, then the link", () => {
    const text = buildItineraryText({
      tripName: "Đà Lạt cuối tuần",
      destination: "Đà Lạt",
      url: "https://www.tripshare.tech/trips/t1/plan",
      formatDate: (date) => date.split("-").reverse().slice(0, 2).join("/"),
      labels,
      days: [
        {
          id: "d1",
          date: "2026-12-20",
          dayIndex: 1,
          notes: "Mang áo\nkhoác",
          stops: [
            {
              id: "s1",
              name: "Hồ Xuân Hương",
              address: "Trung tâm",
              latitude: 0,
              longitude: 0,
              startTime: "09:30",
              notes: "Đi bộ một vòng",
            },
            {
              id: "s2",
              name: "Quán cà phê",
              address: null,
              latitude: 0,
              longitude: 0,
              startTime: null,
              notes: null,
            },
          ],
        },
        { id: "d2", date: "2026-12-21", dayIndex: 2, notes: null, stops: [] },
      ],
    });
    expect(text).toBe(
      [
        "Đà Lạt cuối tuần · Đà Lạt",
        "",
        "Ngày 1 · 20/12",
        "• 09:30 Hồ Xuân Hương (Trung tâm)",
        "  Đi bộ một vòng",
        "• Quán cà phê",
        "Ghi chú: Mang áo khoác",
        "",
        "Xem trên TripShare: https://www.tripshare.tech/trips/t1/plan",
        "",
      ].join("\n"),
    );
  });

  it("says when nothing is planned yet", () => {
    const text = buildItineraryText({
      tripName: "Trip",
      destination: "Huế",
      url: "https://x/plan",
      formatDate: (date) => date,
      labels,
      days: [{ id: "d1", date: "2026-12-20", dayIndex: 1, notes: "  ", stops: [] }],
    });
    expect(text).toBe("Trip · Huế\n\nChưa có điểm nào.\n\nXem trên TripShare: https://x/plan\n");
  });
});
