import { defineMessages } from "@/shared/i18n/messages";

// Plan 39 §4.4–4.5: text shared by several community screens (spend labels, engagement counts).
// Area dictionaries live next to their components: explore/, detail/, publication/, draft/,
// assistant/, engagement/. Vietnamese: sentence case, "bạn", verbs on buttons; glossary §4.5 only.

export const communityMessages = defineMessages(
  {
    spend: {
      tiers: { LOW: "Budget", MEDIUM: "Mid-range", HIGH: "Premium" },
      solo: "Solo",
      people: (label: string) => `${label} people`,
      groupSize: (count: number) => `${count} ${count === 1 ? "person" : "people"}`,
      perPersonPerDay: (amount: string) => `~${amount} per person/day`,
      total: (amount: string) => `Total ${amount}`,
    },
  },
  {
    spend: {
      tiers: { LOW: "Tiết kiệm", MEDIUM: "Tầm trung", HIGH: "Cao cấp" },
      solo: "Một mình",
      people: (label) => `${label} người`,
      groupSize: (count) => `${count} người`,
      perPersonPerDay: (amount) => `~${amount}/người/ngày`,
      total: (amount) => `Tổng ${amount}`,
    },
  },
);

/** Nouns for `formatCount` (screen-reader engagement counts): "3 likes" / "3 lượt thích". */
export const COUNT_NOUNS = {
  like: { en: ["like", "likes"], vi: "lượt thích" },
  comment: { en: ["comment", "comments"], vi: "bình luận" },
  view: { en: ["view", "views"], vi: "lượt xem" },
  clone: { en: ["clone", "clones"], vi: "lượt dùng" },
  day: { en: ["day", "days"], vi: "ngày" },
  stop: { en: ["stop", "stops"], vi: "điểm dừng" },
} as const;
