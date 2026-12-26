import { describe, expect, it } from "vitest";

import {
  aiPlanDraftJsonSchema,
  buildPlanDraft,
  createTripFromDraftSchema,
  DEFAULT_REGION_RADIUS,
  distanceKm,
  isPlanDraftUsable,
  normalizeStartTime,
  parseAiPlanDraft,
  PLAN_DRAFT_BUDGET_RANGES_VND,
  PLAN_DRAFT_MAX_ITEMS_PER_DAY,
  PLAN_DRAFT_STOPS_PER_DAY,
  planDraftBudgetScope,
  planDraftRequestSchema,
  planDraftSnapshotSchema,
  regionRadiusKm,
  type AiPlanDraft,
  type DraftDestination,
  type ItemGeocode,
  type NormalizedAiPlanDraft,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";

const request: PlanDraftRequest = planDraftRequestSchema.parse({
  destination: "Đà Lạt",
  days: 2,
  interests: ["cafe", "nature"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
});

const daLat: DraftDestination = {
  name: "Đà Lạt",
  latitude: 11.9404,
  longitude: 108.4583,
  extent: null,
};

function aiItem(
  name: string,
  overrides: Partial<AiPlanDraft["days"][number]["items"][number]> = {},
) {
  return {
    name,
    searchQuery: `${name}, Da Lat`,
    category: "viewpoint",
    startTime: "08:00",
    durationMinutes: 60,
    reason: "Hợp với sở thích thiên nhiên.",
    interests: ["nature" as const],
    ...overrides,
  };
}

const validAi: AiPlanDraft = {
  title: "2 ngày Đà Lạt",
  summary: "Cafe và thiên nhiên.",
  days: [
    { dayIndex: 1, theme: "Trung tâm", items: [aiItem("Hồ Xuân Hương"), aiItem("Chợ Đà Lạt")] },
    {
      dayIndex: 2,
      theme: "Ngoại ô",
      items: [aiItem("Thung lũng Tình Yêu"), aiItem("Cafe Túi Mơ To", { interests: ["cafe"] })],
    },
  ],
  tips: ["Mang áo khoác."],
};

function normalized(ai: AiPlanDraft = validAi): NormalizedAiPlanDraft {
  const result = parseAiPlanDraft(ai, request);
  if (!result.ok) throw new Error(result.issue);
  return result.draft;
}

function found(latitude: number, longitude: number): ItemGeocode {
  return {
    status: "FOUND",
    place: { latitude, longitude, address: "Đà Lạt, Lâm Đồng", category: "lake" },
  };
}

describe("planDraftRequestSchema", () => {
  it("accepts a full request and drops an empty note", () => {
    const parsed = planDraftRequestSchema.parse({
      destination: "  Hội An ",
      days: 3,
      interests: ["food"],
      pace: "relaxed",
      budget: "budget",
      group: "couple",
      note: "   ",
    });
    expect(parsed.destination).toBe("Hội An");
    expect(parsed.note).toBeUndefined();
  });

  it.each([
    ["too many days", { days: 8 }],
    ["zero days", { days: 0 }],
    ["no interests", { interests: [] }],
    ["six interests", { interests: ["food", "cafe", "nature", "beach", "history", "culture"] }],
    ["duplicate interest", { interests: ["food", "food"] }],
    ["unknown interest", { interests: ["golf"] }],
    ["long note (wave A: 200)", { note: "x".repeat(201) }],
    [
      "lower-case country code",
      {
        destinationPlace: {
          name: "Tokyo",
          countryCode: "jp",
          latitude: 35.68,
          longitude: 139.69,
          extent: null,
          kind: "city",
        },
      },
    ],
    [
      "bad latitude",
      {
        destinationPlace: {
          name: "X",
          countryCode: "VN",
          latitude: 95,
          longitude: 105,
          extent: null,
          kind: "city",
        },
      },
    ],
    [
      "locality kind",
      {
        destinationPlace: {
          name: "X",
          countryCode: "VN",
          latitude: 10,
          longitude: 105,
          extent: null,
          kind: "locality",
        },
      },
    ],
    [
      "extra destinationPlace key",
      {
        destinationPlace: {
          name: "X",
          countryCode: "VN",
          latitude: 10,
          longitude: 105,
          extent: null,
          kind: "city",
          id: 1,
        },
      },
    ],
    ["short destination", { destination: "A" }],
    ["extra key", { extra: true }],
  ])("rejects %s", (_label, override) => {
    const base = {
      destination: "Huế",
      days: 2,
      interests: ["history"],
      pace: "balanced",
      budget: "moderate",
      group: "solo",
    };
    expect(planDraftRequestSchema.safeParse({ ...base, ...override }).success).toBe(false);
  });

  it("accepts a 200-character note and a picked destination suggestion (wave A)", () => {
    const parsed = planDraftRequestSchema.parse({
      destination: "Tokyo",
      days: 2,
      interests: ["food"],
      pace: "packed",
      budget: "premium",
      group: "couple",
      note: "x".repeat(200),
      destinationPlace: {
        name: "Tokyo",
        countryCode: "JP",
        latitude: 35.68,
        longitude: 139.69,
        extent: { west: 138.9, south: 35.5, east: 139.9, north: 35.9 },
        kind: "region",
      },
    });
    expect(parsed.destinationPlace?.countryCode).toBe("JP");
    expect(PLAN_DRAFT_STOPS_PER_DAY.packed).toEqual({ min: 4, max: 5 });
  });
});

describe("planDraftBudgetScope (wave A, A-D6)", () => {
  it("is domestic for VN, unknown or missing countries and international otherwise", () => {
    expect(planDraftBudgetScope("VN")).toBe("domestic");
    expect(planDraftBudgetScope(null)).toBe("domestic");
    expect(planDraftBudgetScope(undefined)).toBe("domestic");
    expect(planDraftBudgetScope("JP")).toBe("international");
    expect(PLAN_DRAFT_BUDGET_RANGES_VND.domestic.budget.max).toBe(500_000);
    expect(PLAN_DRAFT_BUDGET_RANGES_VND.international.premium.min).toBe(4_000_000);
  });
});

describe("aiPlanDraftJsonSchema", () => {
  it("is a strict object schema with every field required and no dialect key", () => {
    const schema = aiPlanDraftJsonSchema() as {
      $schema?: string;
      type: string;
      required: string[];
      additionalProperties: boolean;
      properties: {
        days: {
          items: {
            required: string[];
            properties: { items: { items: { required: string[]; additionalProperties: boolean } } };
          };
        };
      };
    };
    expect(schema.$schema).toBeUndefined();
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required.sort()).toEqual(["days", "summary", "tips", "title"]);
    const item = schema.properties.days.items.properties.items.items;
    expect(item.additionalProperties).toBe(false);
    expect(item.required.sort()).toEqual(
      [
        "category",
        "durationMinutes",
        "interests",
        "name",
        "reason",
        "searchQuery",
        "startTime",
      ].sort(),
    );
  });
});

describe("normalizeStartTime", () => {
  it.each([
    ["08:30", "08:30"],
    ["8:05", "08:05"],
    [" 23:59 ", "23:59"],
    ["24:00", null],
    ["7h30", null],
    ["", null],
    [null, null],
  ])("%s → %s", (input, expected) => {
    expect(normalizeStartTime(input)).toBe(expected);
  });
});

describe("parseAiPlanDraft", () => {
  it("accepts a valid draft and renumbers days by position", () => {
    const draft = normalized({
      ...validAi,
      days: validAi.days.map((day) => ({ ...day, dayIndex: 0 })),
    });
    expect(draft.days.map((day) => day.dayIndex)).toEqual([1, 2]);
  });

  it("fails on the wrong shape with a path", () => {
    const result = parseAiPlanDraft({ ...validAi, days: "two" }, request);
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.issue).toMatch(/^days:/);
  });

  it("fails on extra keys", () => {
    expect(parseAiPlanDraft({ ...validAi, extra: 1 }, request).ok).toBe(false);
  });

  it("fails when the day count differs from the request", () => {
    const result = parseAiPlanDraft({ ...validAi, days: validAi.days.slice(0, 1) }, request);
    expect(!result.ok && result.issue).toContain("expected exactly 2 days");
  });

  it("fails when a day has no named stops", () => {
    const ai = {
      ...validAi,
      days: [validAi.days[0]!, { dayIndex: 2, theme: "", items: [aiItem("  ")] }],
    };
    const result = parseAiPlanDraft(ai, request);
    expect(!result.ok && result.issue).toContain("day 2 has no stops");
  });

  it("repairs lengths, times, durations, search queries and duplicate interests", () => {
    const ai = {
      ...validAi,
      days: [
        {
          dayIndex: 1,
          theme: "Trung tâm",
          items: [
            aiItem("N".repeat(200), {
              searchQuery: "  ",
              category: "  ",
              startTime: "9:15",
              durationMinutes: 2_000,
              interests: ["nature", "nature"],
            }),
            aiItem("Chợ", { startTime: "late", durationMinutes: 0 }),
            aiItem("Ga", { durationMinutes: 3.6 }),
          ],
        },
        validAi.days[1]!,
      ],
      tips: ["  ", "a", "b", "c", "d", "e", "f"],
    };
    const draft = normalized(ai);
    const [first, second, third] = draft.days[0]!.items;
    expect(first!.name).toHaveLength(160);
    expect(first!.searchQuery).toBe(first!.name);
    expect(first!.category).toBeNull();
    expect(first!.startTime).toBe("09:15");
    expect(first!.durationMinutes).toBe(720);
    expect(first!.interests).toEqual(["nature"]);
    expect(second!.startTime).toBeNull();
    expect(second!.durationMinutes).toBe(15);
    expect(third!.durationMinutes).toBe(15);
    expect(draft.tips).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("keeps at most the per-day stop limit", () => {
    const items = Array.from({ length: PLAN_DRAFT_MAX_ITEMS_PER_DAY + 3 }, (_, index) =>
      aiItem(`Stop ${index}`),
    );
    const draft = normalized({
      ...validAi,
      days: [{ dayIndex: 1, theme: "", items }, validAi.days[1]!],
    });
    expect(draft.days[0]!.items).toHaveLength(PLAN_DRAFT_MAX_ITEMS_PER_DAY);
  });
});

describe("distanceKm and regionRadiusKm", () => {
  it("measures Hà Nội → TP.HCM at about 1,140 km", () => {
    const km = distanceKm(
      { latitude: 21.0285, longitude: 105.8542 },
      { latitude: 10.7769, longitude: 106.7009 },
    );
    expect(km).toBeGreaterThan(1_130);
    expect(km).toBeLessThan(1_150);
  });

  it("uses the floor without an extent", () => {
    expect(regionRadiusKm(null)).toBe(DEFAULT_REGION_RADIUS.floorKm);
    expect(DEFAULT_REGION_RADIUS.floorKm).toBe(80); // plan 35 F-D10
  });

  it("uses half the diagonal plus the buffer, clamped to floor and ceiling", () => {
    const city = { west: 108.4, south: 11.9, east: 108.5, north: 11.98 }; // ~14 km diagonal
    expect(regionRadiusKm(city)).toBe(DEFAULT_REGION_RADIUS.floorKm);
    const province = { west: 104.5, south: 22.4, east: 105.6, north: 23.4 }; // Hà Giang, ~160 km diagonal
    const radius = regionRadiusKm(province);
    expect(radius).toBeGreaterThan(90);
    expect(radius).toBeLessThan(110);
    const country = { west: 102, south: 8, east: 110, north: 23.5 };
    expect(regionRadiusKm(country)).toBe(DEFAULT_REGION_RADIUS.ceilingKm);
  });
});

describe("buildPlanDraft", () => {
  const generatedAt = new Date("2026-10-25T03:00:00.000Z");

  it("builds a valid snapshot with keys, order, notes and coverage", () => {
    const result = buildPlanDraft({
      request,
      destination: daLat,
      ai: normalized(),
      geocodes: [
        [found(11.9365, 108.4448), found(11.9429, 108.4372)],
        [found(11.9786, 108.4497), found(11.9445, 108.4419)],
      ],
      generatedAt,
    });
    const { draft } = result;
    expect(result).toMatchObject({ proposedItemCount: 4, keptItemCount: 4 });
    expect(draft.snapshot.places.map((place) => place.key)).toEqual([
      "place_1",
      "place_2",
      "place_3",
      "place_4",
    ]);
    expect(draft.snapshot.places[0]).toMatchObject({
      name: "Hồ Xuân Hương",
      category: "viewpoint",
      address: "Đà Lạt, Lâm Đồng",
    });
    expect(draft.snapshot.days[1]!.items.map((item) => item.order)).toEqual([0, 1]);
    expect(draft.snapshot.days[0]!.notes).toBe("Trung tâm");
    expect(draft.snapshot.days[0]!.items[0]!.notes).toBe(
      "Hợp với sở thích thiên nhiên. Khoảng 60 phút.",
    );
    expect(draft.snapshot.notes).toBe("Cafe và thiên nhiên.\n• Mang áo khoác.");
    expect(draft.interestCoverage).toEqual({ cafe: 1, nature: 3 });
    expect(draft).toMatchObject({
      title: "2 ngày Đà Lạt",
      destination: "Đà Lạt",
      durationDays: 2,
      dropped: [],
      emptyDays: [],
    });
    expect(draft.generatedAt).toBe("2026-10-25T03:00:00.000Z");
    expect(planDraftSnapshotSchema.safeParse(draft.snapshot).success).toBe(true);
    expect(isPlanDraftUsable(result)).toBe(true);
  });

  it("drops not-found and too-far stops, keeps an emptied day and reports it", () => {
    const result = buildPlanDraft({
      request,
      destination: daLat,
      ai: normalized(),
      geocodes: [
        [found(11.9365, 108.4448), { status: "NOT_FOUND" }],
        [found(10.7769, 106.7009), { status: "NOT_FOUND" }],
      ],
      generatedAt,
    });
    expect(result).toMatchObject({ proposedItemCount: 4, keptItemCount: 1 });
    expect(result.draft.dropped).toEqual([
      { dayIndex: 1, name: "Chợ Đà Lạt", reason: "NOT_FOUND" },
      { dayIndex: 2, name: "Thung lũng Tình Yêu", reason: "TOO_FAR" },
      { dayIndex: 2, name: "Cafe Túi Mơ To", reason: "NOT_FOUND" },
    ]);
    expect(result.draft.emptyDays).toEqual([2]);
    expect(result.draft.snapshot.days[1]!.items).toEqual([]);
    expect(result.draft.interestCoverage).toEqual({ cafe: 0, nature: 1 });
    // Plan 35 F-D5: one stop of four is still a draft.
    expect(isPlanDraftUsable(result)).toBe(true);
    expect(planDraftSnapshotSchema.safeParse(result.draft.snapshot).success).toBe(true);
  });

  it("treats a missing geocode as not found", () => {
    const result = buildPlanDraft({
      request,
      destination: daLat,
      ai: normalized(),
      geocodes: [],
      generatedAt,
    });
    expect(result.keptItemCount).toBe(0);
    expect(result.draft.emptyDays).toEqual([1, 2]);
  });

  it("merges a repeated place into one key and falls back to a default title", () => {
    const ai = normalized({
      ...validAi,
      title: "",
      days: [
        { dayIndex: 1, theme: "", items: [aiItem("Hồ Xuân Hương")] },
        { dayIndex: 2, theme: "", items: [aiItem("hồ xuân hương", { category: "" })] },
      ],
    });
    const result = buildPlanDraft({
      request,
      destination: daLat,
      ai,
      geocodes: [[found(11.93651, 108.44481)], [found(11.93649, 108.44479)]],
      generatedAt,
    });
    expect(result.draft.snapshot.places).toHaveLength(1);
    expect(result.draft.snapshot.days.map((day) => day.items[0]!.placeKey)).toEqual([
      "place_1",
      "place_1",
    ]);
    expect(result.draft.snapshot.days[0]!.notes).toBeNull();
    expect(result.draft.title).toBe("2 ngày ở Đà Lạt");
  });

  it("writes the fixed parts in English for an English draft", () => {
    const ai = normalized({
      ...validAi,
      title: "",
      days: [
        { dayIndex: 1, theme: "", items: [aiItem("Hồ Xuân Hương", { reason: "Calm lake." })] },
        { dayIndex: 2, theme: "", items: [aiItem("Chợ Đà Lạt", { reason: "" })] },
      ],
    });
    const { draft } = buildPlanDraft({
      request: { ...request, language: "en" },
      destination: daLat,
      ai,
      geocodes: [[found(11.9365, 108.4448)], [found(11.9429, 108.4372)]],
      generatedAt,
    });
    expect(draft.title).toBe("2 days in Đà Lạt");
    expect(draft.snapshot.days.map((day) => day.items[0]!.notes)).toEqual([
      "Calm lake. About 60 min.",
      "About 60 min.",
    ]);
  });

  it.each([
    ["浅草寺", "Senso-ji, Tokyo", "Senso-ji (浅草寺)"],
    ["アメ横商店街", "Ameyoko Shopping Street, Tokyo", "Ameyoko Shopping Street (アメ横商店街)"],
    ["วัดพระแก้ว", "Wat Phra Kaew, Bangkok", "Wat Phra Kaew (วัดพระแก้ว)"],
    ["Senso-ji (浅草寺)", "Senso-ji, Tokyo", "Senso-ji (浅草寺)"],
    ["浅草寺", "浅草寺, 東京", "浅草寺"],
    ["Hồ Xuân Hương", "Xuan Huong Lake, Da Lat", "Hồ Xuân Hương"],
  ])("names %s so a traveller can read it", (name, searchQuery, expected) => {
    const ai = normalized({
      ...validAi,
      days: [
        { dayIndex: 1, theme: "", items: [aiItem(name, { searchQuery })] },
        { dayIndex: 2, theme: "", items: [aiItem(name, { searchQuery })] },
      ],
    });
    const { draft } = buildPlanDraft({
      request,
      destination: daLat,
      ai,
      geocodes: [[found(11.9365, 108.4448)], [{ status: "NOT_FOUND" }]],
      generatedAt,
    });
    expect(draft.snapshot.places.map((place) => place.name)).toEqual([expected]);
    expect(draft.dropped.map((stop) => stop.name)).toEqual([expected]);
  });

  it("is usable with any stop left, and not with none (plan 35 F-D5)", () => {
    expect(isPlanDraftUsable({ keptItemCount: 2 })).toBe(true);
    expect(isPlanDraftUsable({ keptItemCount: 1 })).toBe(true);
    expect(isPlanDraftUsable({ keptItemCount: 0 })).toBe(false);
  });
});

describe("createTripFromDraftSchema", () => {
  const snapshot = buildPlanDraft({
    request,
    destination: daLat,
    ai: normalized(),
    geocodes: [
      [found(11.9365, 108.4448), found(11.9429, 108.4372)],
      [found(11.9786, 108.4497), found(11.9445, 108.4419)],
    ],
    generatedAt: new Date(),
  }).draft.snapshot;
  const body = { title: "2 ngày Đà Lạt", destination: "Đà Lạt", snapshot, startDate: "2026-12-01" };

  it("accepts a built draft and defaults the currency to VND", () => {
    const parsed = createTripFromDraftSchema.parse(body);
    expect(parsed.currency).toBe("VND");
    expect(parsed.name).toBeUndefined();
  });

  it.each([
    [
      "an unknown place key",
      {
        ...snapshot,
        days: [
          {
            ...snapshot.days[0]!,
            items: [{ ...snapshot.days[0]!.items[0]!, placeKey: "place_99" }],
          },
          snapshot.days[1]!,
        ],
      },
    ],
    ["a duplicate place key", { ...snapshot, places: [...snapshot.places, snapshot.places[0]!] }],
    [
      "out-of-order stops",
      {
        ...snapshot,
        days: [
          {
            ...snapshot.days[0]!,
            items: snapshot.days[0]!.items.map((item) => ({ ...item, order: 5 })),
          },
          snapshot.days[1]!,
        ],
      },
    ],
    [
      "wrong day numbering",
      { ...snapshot, days: snapshot.days.map((day) => ({ ...day, dayIndex: 3 })) },
    ],
    [
      "eight days",
      {
        ...snapshot,
        days: Array.from({ length: 8 }, (_, index) => ({
          dayIndex: index + 1,
          notes: null,
          items: [],
        })),
      },
    ],
    [
      "too many stops in a day",
      {
        ...snapshot,
        days: [
          {
            ...snapshot.days[0]!,
            items: Array.from({ length: 9 }, (_, order) => ({
              placeKey: "place_1",
              order,
              startTime: null,
              notes: null,
            })),
          },
          snapshot.days[1]!,
        ],
      },
    ],
    [
      "a long place name",
      {
        ...snapshot,
        places: snapshot.places.map((place) => ({ ...place, name: "x".repeat(161) })),
      },
    ],
    [
      "a blank place name",
      { ...snapshot, places: snapshot.places.map((place) => ({ ...place, name: "   " })) },
    ],
    [
      "bad coordinates",
      { ...snapshot, places: snapshot.places.map((place) => ({ ...place, latitude: 95 })) },
    ],
  ])("rejects %s", (_label, badSnapshot) => {
    expect(createTripFromDraftSchema.safeParse({ ...body, snapshot: badSnapshot }).success).toBe(
      false,
    );
  });

  it("rejects a bad start date, currency and extra keys", () => {
    expect(createTripFromDraftSchema.safeParse({ ...body, startDate: "2026-02-30" }).success).toBe(
      false,
    );
    expect(createTripFromDraftSchema.safeParse({ ...body, currency: "ZZZ" }).success).toBe(false);
    expect(createTripFromDraftSchema.safeParse({ ...body, extra: 1 }).success).toBe(false);
  });
});
