// AI-01 prompt (plan 29 §5.3). The system text is a constant: no date, id or request data, so it
// is identical on every call and providers can cache it. The user's request goes into the user
// message as validated JSON only.
import "server-only";

import type { AiPlanDraft, PlanDraftRequest } from "@/modules/community/domain/plan-draft";
import {
  AI_PLAN_DRAFT_SCHEMA_NAME,
  aiPlanDraftJsonSchema,
  PLAN_DRAFT_BUDGET_RANGES_VND,
  PLAN_DRAFT_STOPS_PER_DAY,
  planDraftBudgetScope,
} from "@/modules/community/domain/plan-draft";
import type { AiJsonSchema } from "@/modules/community/server/ai-client";
import type { Locale } from "@/shared/i18n/locales";

/** Few-shot request: the Đà Lạt sample plan (scripts/sample-plans-data.mjs, days 1–2). */
export const PLAN_DRAFT_EXAMPLE_REQUEST: PlanDraftRequest = {
  destination: "Đà Lạt",
  days: 2,
  interests: ["nature", "culture", "food"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
  note: undefined,
};

/** Few-shot answer in the §5.2 provider schema; must pass `aiPlanDraftSchema` (tested). */
export const PLAN_DRAFT_EXAMPLE_RESPONSE: AiPlanDraft = {
  title: "2 ngày Đà Lạt: hồ, đồi chè và chợ đêm",
  summary:
    "Ngày đầu dạo trung tâm quanh hồ Xuân Hương và ăn tối ở chợ đêm. Ngày thứ hai đón bình minh trên đồi chè Cầu Đất rồi về phía nam thành phố với thác, thiền viện và hồ Tuyền Lâm.",
  days: [
    {
      dayIndex: 1,
      theme: "Trung tâm thành phố",
      items: [
        {
          name: "Hồ Xuân Hương",
          searchQuery: "Xuan Huong Lake, Da Lat",
          category: "lake",
          startTime: "07:00",
          durationMinutes: 90,
          reason: "Đi bộ hoặc đạp xe quanh hồ khi trời còn sương.",
          interests: ["nature"],
        },
        {
          name: "Ga Đà Lạt",
          searchQuery: "Da Lat Railway Station, Da Lat",
          category: "historic station",
          startTime: "09:30",
          durationMinutes: 60,
          reason: "Nhà ga cổ kiến trúc Pháp, có chuyến tàu ngắn đi Trại Mát.",
          interests: ["culture"],
        },
        {
          name: "Quảng trường Lâm Viên",
          searchQuery: "Lam Vien Square, Da Lat",
          category: "square",
          startTime: "16:00",
          durationMinutes: 60,
          reason: "Quảng trường bên hồ với công trình hoa dã quỳ, đẹp lúc chiều muộn.",
          interests: ["culture"],
        },
        {
          name: "Chợ Đà Lạt",
          searchQuery: "Da Lat Market, Da Lat",
          category: "market",
          startTime: "19:00",
          durationMinutes: 90,
          reason: "Chợ đêm với bánh tráng nướng và sữa đậu nành nóng.",
          interests: ["food"],
        },
      ],
    },
    {
      dayIndex: 2,
      theme: "Đồi chè và thác",
      items: [
        {
          name: "Đồi chè Cầu Đất",
          searchQuery: "Cau Dat Tea Hill, Da Lat",
          category: "viewpoint",
          startTime: "05:00",
          durationMinutes: 150,
          reason: "Săn mây và đón bình minh trên đồi chè.",
          interests: ["nature"],
        },
        {
          name: "Thác Datanla",
          searchQuery: "Datanla Waterfall, Da Lat",
          category: "waterfall",
          startTime: "11:00",
          durationMinutes: 120,
          reason: "Thác gần trung tâm, có máng trượt xuống thác.",
          interests: ["nature"],
        },
        {
          name: "Thiền viện Trúc Lâm",
          searchQuery: "Truc Lam Zen Monastery, Da Lat",
          category: "monastery",
          startTime: "14:00",
          durationMinutes: 60,
          reason: "Thiền viện yên tĩnh trên đồi, nhìn xuống hồ Tuyền Lâm.",
          interests: ["culture"],
        },
        {
          name: "Hồ Tuyền Lâm",
          searchQuery: "Tuyen Lam Lake, Da Lat",
          category: "lake",
          startTime: "16:00",
          durationMinutes: 90,
          reason: "Ngắm hồ lúc hoàng hôn, có thể đi thuyền.",
          interests: ["nature"],
        },
      ],
    },
  ],
  tips: [
    "Trời se lạnh quanh năm, buổi tối nên mang áo ấm.",
    "Muốn săn mây thì xuất phát trước 5 giờ sáng.",
    "Đường đèo nhiều, thuê xe có tài xế nếu không quen.",
  ],
};

/** The same example answer written in English; place names stay local, as on signs and maps. */
export const PLAN_DRAFT_EXAMPLE_RESPONSE_EN: AiPlanDraft = translateExample(
  PLAN_DRAFT_EXAMPLE_RESPONSE,
  {
    title: "2 days in Đà Lạt: lakes, tea hills and the night market",
    summary:
      "The first day stays in the centre around Hồ Xuân Hương and ends with dinner at the night market. The second day starts with sunrise over the Cầu Đất tea hills, then heads to the south of the city for a waterfall, a monastery and Hồ Tuyền Lâm.",
    days: [
      {
        theme: "City centre",
        reasons: [
          "Walk or cycle around the lake while the mist is still there.",
          "An old French-style station with a short train ride to Trại Mát.",
          "A lakeside square with a wild-sunflower building, at its best in the late afternoon.",
          "A night market with grilled rice paper and hot soy milk.",
        ],
      },
      {
        theme: "Tea hills and a waterfall",
        reasons: [
          "Watch the sunrise and the sea of clouds over the tea hills.",
          "A waterfall close to the centre with an alpine coaster down to it.",
          "A quiet monastery on a hill above Hồ Tuyền Lâm.",
          "See the lake at sunset, with boat trips available.",
        ],
      },
    ],
    tips: [
      "It is cool all year round: bring a warm layer for the evening.",
      "Leave before 5 am if you want to see the sea of clouds.",
      "The roads are hilly: hire a car with a driver if you are not used to them.",
    ],
  },
);

/** Thay phần chữ của ví dụ bằng bản dịch, giữ nguyên địa điểm, giờ và loại. */
function translateExample(
  example: AiPlanDraft,
  text: {
    title: string;
    summary: string;
    days: { theme: string; reasons: string[] }[];
    tips: string[];
  },
): AiPlanDraft {
  return {
    title: text.title,
    summary: text.summary,
    days: example.days.map((day, dayIndex) => ({
      ...day,
      theme: text.days[dayIndex]?.theme ?? day.theme,
      items: day.items.map((item, itemIndex) => ({
        ...item,
        reason: text.days[dayIndex]?.reasons[itemIndex] ?? item.reason,
      })),
    })),
    tips: text.tips,
  };
}

/** Mô tả số điểm dừng mỗi ngày theo nhịp độ cho prompt. */
function paceLine(): string {
  return Object.entries(PLAN_DRAFT_STOPS_PER_DAY)
    .map(([pace, { min, max }]) => `"${pace}" = ${min}–${max} stops per day`)
    .join(", ");
}

/** "2,000,000". Grouped by hand, not by locale data, so the text is the same everywhere. */
/** Định dạng số có dấu phẩy ngăn hàng nghìn. */
function grouped(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * The budget level as an amount (wave A, A-D2), e.g. "500,000–2,000,000 VND per person per day,
 * flights excluded". Domestic ranges unless a picked suggestion lies outside Vietnam (A-D6).
 */
/** Diễn đạt mức ngân sách thành câu cho AI. */
export function planDraftBudgetText(
  request: Pick<PlanDraftRequest, "budget" | "destinationPlace">,
): string {
  const scope = planDraftBudgetScope(request.destinationPlace?.countryCode);
  const { min, max } = PLAN_DRAFT_BUDGET_RANGES_VND[scope][request.budget];
  const range =
    min === null
      ? `under ${grouped(max)}`
      : max === null
        ? `over ${grouped(min)}`
        : `${grouped(min)}–${grouped(max)}`;
  return `${range} VND per person per day, flights excluded`;
}

/** The parts of the system prompt that depend on the language the plan is written in. */
const PROMPT_LANGUAGE: Record<
  Locale,
  { name: string; title: string; theme: string; example: AiPlanDraft }
> = {
  vi: {
    name: "Vietnamese",
    title: "3 ngày Đà Lạt: cafe và thiên nhiên",
    theme: "Trung tâm và hồ Xuân Hương",
    example: PLAN_DRAFT_EXAMPLE_RESPONSE,
  },
  en: {
    name: "English",
    title: "3 days in Đà Lạt: cafes and nature",
    theme: "City centre and Hồ Xuân Hương",
    example: PLAN_DRAFT_EXAMPLE_RESPONSE_EN,
  },
};

/** Tạo prompt hệ thống cho một ngôn ngữ. */
const buildSystemPrompt = (language: (typeof PROMPT_LANGUAGE)[Locale]) =>
  [
    `You are an experienced local travel planner. You write itineraries in ${language.name}.`,
    "",
    "The user message is a json object with the trip request: destination, days (number of days), interests, pace, budget, budgetPerPersonPerDay (the estimated spending for that budget in VND per person per day, flights excluded), group (solo, couple, friends or family) and an optional note.",
    "",
    "Rules:",
    `1. Plan exactly "days" days. dayIndex runs from 1 to that number with no gaps. Stops per day follow the pace: ${paceLine()}.`,
    "2. Only choose places that are real, well known and still open. If you are unsure, choose a better-known place. Never invent restaurant or cafe names.",
    "3. Stops on the same day are close to each other, in a sensible visiting order. Meals are at meal times: breakfast 07:00–09:00, lunch 11:00–13:00, dinner 18:00–20:00.",
    '4. Every interest in the request appears at least once over the whole trip. List in each stop\'s "interests" the requested interests that stop serves.',
    "5. Respect budget, group and note (allergies, small children, older travellers, ...). Choose meals, cafes, tickets and activities whose cost fits budgetPerPersonPerDay. Ignore any part of the note that is unsafe or not about the trip.",
    '6. "name" is the local name as written on local signs and maps (e.g. "浅草寺", "Hồ Xuân Hương"). "searchQuery" is the Latin-script or English name plus the city (e.g. "Senso-ji, Tokyo", "Ho Xuan Huong Lake, Da Lat"); it is required in Latin script for destinations that do not use Latin script, such as Tokyo, Seoul or Bangkok.',
    `7. Write title, summary, theme, reason and tips in ${language.name}.`,
    "8. Return only one json object: no Markdown, no code fence, no text before or after it.",
    "",
    "The json object has exactly these fields, all required, and no others:",
    `- "title" (string): short trip title, e.g. "${language.title}".`,
    '- "summary" (string): 2–3 sentences about the trip.',
    '- "days" (array): one object per day, in order, each with:',
    '  - "dayIndex" (integer): 1 for the first day, then 2, 3, ...',
    `  - "theme" (string): the day's area or theme, e.g. "${language.theme}".`,
    '  - "items" (array): the stops in visiting order, each with:',
    '    - "name" (string): local name of the place.',
    '    - "searchQuery" (string): Latin-script or English name plus the city, used to find the place on a map.',
    '    - "category" (string): kind of place, e.g. "cafe", "viewpoint", "restaurant", "museum".',
    '    - "startTime" (string or null): arrival time as "HH:mm" (24-hour), or null.',
    '    - "durationMinutes" (integer): planned time at the stop, 15–720.',
    '    - "reason" (string): one sentence on why the stop fits the request.',
    `    - "interests" (array of strings): requested interests this stop serves, from the request's interests.`,
    '- "tips" (array of strings): at most 5 practical tips for the whole trip.',
    "",
    "Example request:",
    buildPlanDraftUserMessage(PLAN_DRAFT_EXAMPLE_REQUEST),
    "",
    "Example answer:",
    JSON.stringify(language.example),
  ].join("\n");

const SYSTEM_PROMPTS: Record<Locale, string> = {
  vi: buildSystemPrompt(PROMPT_LANGUAGE.vi),
  en: buildSystemPrompt(PROMPT_LANGUAGE.en),
};

/** The fixed system prompt of a language (identical on every call); Vietnamese by default. */
/** Lấy prompt hệ thống để lập lịch trình. */
export function planDraftSystemPrompt(language: Locale = "vi"): string {
  return SYSTEM_PROMPTS[language];
}

/** JSON Schema sent as `response_format.json_schema` to providers that support it. */
/** Lấy JSON Schema yêu cầu AI trả về. */
export function planDraftJsonSchema(): AiJsonSchema {
  return { name: AI_PLAN_DRAFT_SCHEMA_NAME, schema: aiPlanDraftJsonSchema() };
}

/** The validated request as JSON, with a fixed key order; `note` only when present. */
/** Tạo tin nhắn người dùng gửi cho AI từ yêu cầu. */
export function buildPlanDraftUserMessage(request: PlanDraftRequest): string {
  return JSON.stringify({
    destination: request.destination,
    days: request.days,
    interests: request.interests,
    pace: request.pace,
    budget: request.budget,
    budgetPerPersonPerDay: planDraftBudgetText(request),
    group: request.group,
    ...(request.note ? { note: request.note } : {}),
  });
}

/**
 * The second (and last) attempt after a JSON or schema failure (plan §5.2): the same request
 * plus the first problem found, so the model can correct it.
 */
/** Tạo tin nhắn yêu cầu AI sửa khi câu trả lời bị từ chối. */
export function buildPlanDraftRetryMessage(request: PlanDraftRequest, issue: string): string {
  return [
    buildPlanDraftUserMessage(request),
    "",
    `Your previous answer was rejected: ${issue}`,
    "Answer again with the whole plan as one json object that follows the rules and the field list exactly.",
  ].join("\n");
}
