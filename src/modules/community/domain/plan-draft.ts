// AI-01 plan draft contract (docs/plans/29-ai-01-plan-draft-plan.md §5–§6.1, frozen at O1).
// Pure: no provider, network or database code. The server turns a provider's JSON into a
// PublicPlanSnapshotV1 with these helpers; the client sends that snapshot back to create a Trip.
import { z } from "zod";

import type {
  PublicPlanSnapshotPlaceV1,
  PublicPlanSnapshotV1,
} from "@/modules/community/domain/dto";
import {
  clonePublicPlanSchema,
  publicPlanSnapshotV1Schema,
} from "@/modules/community/domain/validation";
import { LOCALES, type Locale } from "@/shared/i18n/locales";

export const PLAN_DRAFT_MAX_DAYS = 7;
/** Packed pace asks for 4–5 stops (wave A, A-D4); 8 leaves room and keeps 7 days under the cap. */
export const PLAN_DRAFT_MAX_ITEMS_PER_DAY = 8;
/** Free-text note limit (wave A, A-D3; was 500). */
export const PLAN_DRAFT_NOTE_MAX = 200;
export const PLAN_DRAFT_MAX_PLACES = 60;

export const PLAN_DRAFT_INTERESTS = [
  "food",
  "cafe",
  "nature",
  "beach",
  "history",
  "culture",
  "shopping",
  "nightlife",
  "photography",
  "adventure",
  "family",
] as const;
export const PLAN_DRAFT_PACES = ["relaxed", "balanced", "packed"] as const;
export const PLAN_DRAFT_BUDGETS = ["budget", "moderate", "premium"] as const;
export const PLAN_DRAFT_GROUPS = ["solo", "couple", "friends", "family"] as const;

export type PlanDraftInterest = (typeof PLAN_DRAFT_INTERESTS)[number];
export type PlanDraftPace = (typeof PLAN_DRAFT_PACES)[number];

/** Stops per day the prompt asks for at each pace (plan §5.1). */
export const PLAN_DRAFT_STOPS_PER_DAY: Record<PlanDraftPace, { min: number; max: number }> = {
  relaxed: { min: 2, max: 3 },
  balanced: { min: 3, max: 4 },
  packed: { min: 4, max: 5 },
};

/**
 * Budget ranges in VND per person per day, flights excluded (plan 30 A-D2). `max`/`min` are
 * exclusive/inclusive bounds for display and the prompt; they are estimates, not validation.
 */
export const PLAN_DRAFT_BUDGET_RANGES_VND = {
  domestic: {
    budget: { min: null, max: 500_000 },
    moderate: { min: 500_000, max: 2_000_000 },
    premium: { min: 2_000_000, max: null },
  },
  international: {
    budget: { min: null, max: 1_500_000 },
    moderate: { min: 1_500_000, max: 4_000_000 },
    premium: { min: 4_000_000, max: null },
  },
} as const satisfies Record<
  "domestic" | "international",
  Record<(typeof PLAN_DRAFT_BUDGETS)[number], { min: number | null; max: number | null }>
>;

export type PlanDraftBudgetScope = keyof typeof PLAN_DRAFT_BUDGET_RANGES_VND;

/** ISO 3166-1 alpha-2 code of the "domestic" country (plan 30 A-D6). */
export const PLAN_DRAFT_HOME_COUNTRY = "VN";

/** Domestic unless a chosen suggestion says the destination is in another country (A-D6). */
/** Xác định chuyến đi trong nước hay nước ngoài để ước tính ngân sách. */
export function planDraftBudgetScope(countryCode: string | null | undefined): PlanDraftBudgetScope {
  return countryCode && countryCode !== PLAN_DRAFT_HOME_COUNTRY ? "international" : "domestic";
}

// Limits shared with createPlaceSchema so a draft Place can be saved unchanged.
const NAME_MAX = 160;
const ADDRESS_MAX = 500;
const CATEGORY_MAX = 80;
const SEARCH_QUERY_MAX = 200;
const REASON_MAX = 300;
const THEME_MAX = 160;
const SUMMARY_MAX = 1_000;
const TIP_MAX = 300;
const TIPS_MAX = 5;
const TRIP_NOTES_MAX = 4_000;
const ITEM_NOTES_MAX = 1_000;
const DAY_NOTES_MAX = 500;
const DURATION_MIN = 15;
const DURATION_MAX = 720;

// ---------------------------------------------------------------------------------------------
// Request (plan §5.1)

const latitudeSchema = z.number().finite().min(-90).max(90);
const longitudeSchema = z.number().finite().min(-180).max(180);

/**
 * The destination suggestion the user picked (plan 30 §4.2): when present the server skips the
 * destination lookup and uses these coordinates; `countryCode` picks the budget scope (A-D6).
 */
export const planDraftDestinationPlaceSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  extent: z
    .strictObject({
      west: longitudeSchema,
      south: latitudeSchema,
      east: longitudeSchema,
      north: latitudeSchema,
    })
    .nullable(),
  kind: z.enum(["region", "city"]),
});

export type PlanDraftDestinationPlace = z.output<typeof planDraftDestinationPlaceSchema>;

export const planDraftRequestSchema = z.strictObject({
  destination: z.string().trim().min(2).max(120),
  days: z.number().int().min(1).max(PLAN_DRAFT_MAX_DAYS),
  interests: z
    .array(z.enum(PLAN_DRAFT_INTERESTS))
    .min(1)
    .max(5)
    .refine((values) => new Set(values).size === values.length, "Choose each interest once."),
  pace: z.enum(PLAN_DRAFT_PACES),
  budget: z.enum(PLAN_DRAFT_BUDGETS),
  group: z.enum(PLAN_DRAFT_GROUPS),
  note: z
    .string()
    .trim()
    .max(PLAN_DRAFT_NOTE_MAX)
    .optional()
    .transform((value) => value || undefined),
  destinationPlace: planDraftDestinationPlaceSchema.optional(),
  /** Plan 41 L23: the language the plan is written in; Vietnamese when absent (older clients). */
  language: z.enum(LOCALES).optional(),
});

export type PlanDraftRequestInput = z.input<typeof planDraftRequestSchema>;
export type PlanDraftRequest = z.output<typeof planDraftRequestSchema>;

// ---------------------------------------------------------------------------------------------
// Provider output (plan §5.2). Shape only: every field required, no extra keys, so the same
// schema works for strict `json_schema` providers. Lengths and ranges are enforced afterwards by
// `parseAiPlanDraft`, because providers support few JSON Schema keywords.

const aiPlanDraftItemSchema = z.strictObject({
  name: z.string(),
  searchQuery: z.string(),
  category: z.string(),
  startTime: z.string().nullable(),
  durationMinutes: z.number(),
  reason: z.string(),
  interests: z.array(z.enum(PLAN_DRAFT_INTERESTS)),
});

export const aiPlanDraftSchema = z.strictObject({
  title: z.string(),
  summary: z.string(),
  days: z.array(
    z.strictObject({
      dayIndex: z.number().int(),
      theme: z.string(),
      items: z.array(aiPlanDraftItemSchema),
    }),
  ),
  tips: z.array(z.string()),
});

export type AiPlanDraft = z.output<typeof aiPlanDraftSchema>;

/** JSON Schema for `response_format: json_schema`, without the `$schema` dialect key. */
/** Tạo JSON Schema yêu cầu AI trả đúng cấu trúc. */
export function aiPlanDraftJsonSchema(): Record<string, unknown> {
  const schema = { ...(z.toJSONSchema(aiPlanDraftSchema) as Record<string, unknown>) };
  delete schema.$schema;
  return schema;
}

export const AI_PLAN_DRAFT_SCHEMA_NAME = "plan_draft";

export interface NormalizedAiItem {
  name: string;
  searchQuery: string;
  category: string | null;
  startTime: string | null;
  durationMinutes: number;
  reason: string;
  interests: PlanDraftInterest[];
}

export interface NormalizedAiDay {
  dayIndex: number;
  theme: string;
  items: NormalizedAiItem[];
}

export interface NormalizedAiPlanDraft {
  title: string;
  summary: string;
  days: NormalizedAiDay[];
  tips: string[];
}

export type AiPlanDraftParseResult =
  { ok: true; draft: NormalizedAiPlanDraft } | { ok: false; issue: string };

/** Cuts to at most `max` UTF-16 units without leaving a lone high surrogate. */
/** Cắt chuỗi theo độ dài tối đa mà không làm hỏng ký tự. */
function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  let cut = value.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

/** Gộp khoảng trắng thừa rồi cắt chuỗi. */
function clean(value: string, max: number): string {
  return truncate(value.replace(/\s+/g, " ").trim(), max);
}

/** Accepts "8:30" or "08:30"; anything else becomes null. */
/** Chuẩn hóa giờ bắt đầu về dạng HH:MM. */
export function normalizeStartTime(value: string | null): string | null {
  const match = value?.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

/** zod already rejects NaN and Infinity, so only rounding and clamping remain. */
/** Làm tròn và giới hạn thời lượng. */
function normalizeDuration(value: number): number {
  return Math.min(DURATION_MAX, Math.max(DURATION_MIN, Math.round(value)));
}

/** Lấy mô tả lỗi kiểm tra dữ liệu đầu tiên. */
function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid JSON shape.";
  const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
  return `${path}: ${issue.message}`;
}

/**
 * Validates provider JSON against the request and normalizes it. Only problems a second call
 * could fix are failures (wrong shape, wrong day count, a day without stops); length, time and
 * duration problems are repaired in place. Days are renumbered by position.
 */
/** Kiểm tra và chuẩn hóa bản nháp do AI trả về. */
export function parseAiPlanDraft(
  value: unknown,
  request: PlanDraftRequest,
): AiPlanDraftParseResult {
  const parsed = aiPlanDraftSchema.safeParse(value);
  if (!parsed.success) return { ok: false, issue: firstIssue(parsed.error) };

  const draft = parsed.data;
  if (draft.days.length !== request.days) {
    return {
      ok: false,
      issue: `days: expected exactly ${request.days} days, got ${draft.days.length}.`,
    };
  }

  const days: NormalizedAiDay[] = [];
  for (const [position, day] of draft.days.entries()) {
    const items: NormalizedAiItem[] = [];
    for (const item of day.items) {
      const name = clean(item.name, NAME_MAX);
      if (!name) continue;
      const category = clean(item.category, CATEGORY_MAX);
      items.push({
        name,
        searchQuery: clean(item.searchQuery, SEARCH_QUERY_MAX) || name,
        category: category || null,
        startTime: normalizeStartTime(item.startTime),
        durationMinutes: normalizeDuration(item.durationMinutes),
        reason: clean(item.reason, REASON_MAX),
        interests: [...new Set(item.interests)],
      });
      if (items.length === PLAN_DRAFT_MAX_ITEMS_PER_DAY) break;
    }
    if (items.length === 0) {
      return { ok: false, issue: `days.${position}.items: day ${position + 1} has no stops.` };
    }
    days.push({ dayIndex: position + 1, theme: clean(day.theme, THEME_MAX), items });
  }

  return {
    ok: true,
    draft: {
      title: clean(draft.title, NAME_MAX),
      summary: clean(draft.summary, SUMMARY_MAX),
      days,
      tips: draft.tips
        .map((tip) => clean(tip, TIP_MAX))
        .filter(Boolean)
        .slice(0, TIPS_MAX),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Geography (plan §5.4)

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** Bounding box in degrees. The server maps the geocoder's own extent format to this. */
export interface GeoExtent {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface DraftDestination extends GeoPoint {
  /** Normalized name from the geocoder, shown on the draft and stored on the Trip. */
  name: string;
  extent: GeoExtent | null;
}

export interface GeocodedPlace extends GeoPoint {
  address: string | null;
  category: string | null;
}

export type ItemGeocode = { status: "FOUND"; place: GeocodedPlace } | { status: "NOT_FOUND" };

export interface RegionRadiusConfig {
  floorKm: number;
  bufferKm: number;
  ceilingKm: number;
}

/**
 * Plan 29 §5.4 started at a 30 km floor. Plan 35 F-D10 (user decision 2026-11-18) raised it to
 * 80 km: a picked suggestion can be a ward or a town ("Hà Giang 1 Ward" after the 2025 province
 * merger) whose own extent gives 30 km, while the places people visit there are 60–75 km out.
 */
export const DEFAULT_REGION_RADIUS: RegionRadiusConfig = {
  floorKm: 80,
  bufferKm: 20,
  ceilingKm: 150,
};

const EARTH_RADIUS_KM = 6_371;

/** Đổi độ sang radian. */
function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle (haversine) distance in kilometres. */
/** Tính khoảng cách giữa hai tọa độ theo km. */
export function distanceKm(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Half the extent's diagonal plus a buffer, clamped to [floor, ceiling]; floor without extent. */
/** Tính bán kính vùng hợp lệ quanh điểm đến. */
export function regionRadiusKm(
  extent: GeoExtent | null,
  config: RegionRadiusConfig = DEFAULT_REGION_RADIUS,
): number {
  if (!extent) return config.floorKm;
  const diagonal = distanceKm(
    { latitude: extent.south, longitude: extent.west },
    { latitude: extent.north, longitude: extent.east },
  );
  return Math.min(config.ceilingKm, Math.max(config.floorKm, diagonal / 2 + config.bufferKm));
}

// ---------------------------------------------------------------------------------------------
// Draft DTO (plan §6.1)

export type PlanDraftDropReason = "NOT_FOUND" | "TOO_FAR";

export interface PlanDraftDto {
  title: string;
  destination: string;
  durationDays: number;
  snapshot: PublicPlanSnapshotV1;
  dropped: Array<{ dayIndex: number; name: string; reason: PlanDraftDropReason }>;
  /** dayIndex of each day whose stops were all dropped; the day stays with no items. */
  emptyDays: number[];
  /** Kept stops per requested interest; 0 means the interest is not covered. */
  interestCoverage: Record<string, number>;
  generatedAt: string;
}

export interface BuildPlanDraftInput {
  request: PlanDraftRequest;
  destination: DraftDestination;
  ai: NormalizedAiPlanDraft;
  /** One entry per AI item, same day/item positions as `ai.days[d].items[i]`. */
  geocodes: ItemGeocode[][];
  generatedAt: Date;
  radius?: RegionRadiusConfig;
}

export interface BuildPlanDraftResult {
  draft: PlanDraftDto;
  proposedItemCount: number;
  keptItemCount: number;
}

const NON_LATIN_LETTER = /(?!\p{Script=Latin})\p{L}/u;

/**
 * The stop's name as a traveller can read it: a local name in another script gets the Latin name
 * from `searchQuery` ("Senso-ji, Tokyo") in front, e.g. "Senso-ji (浅草寺)". The local part stays,
 * because it is what signs and taxi drivers use.
 */
/** Tạo tên điểm dừng đọc được, kèm tên bản địa. */
function readableName(item: NormalizedAiItem): string {
  const latin = item.searchQuery.split(",")[0].trim();
  if (!NON_LATIN_LETTER.test(item.name) || !/\p{L}/u.test(latin) || NON_LATIN_LETTER.test(latin)) {
    return item.name;
  }
  if (item.name.toLocaleLowerCase().includes(latin.toLocaleLowerCase())) return item.name;
  const both = `${latin} (${item.name})`;
  return both.length <= NAME_MAX ? both : truncate(latin, NAME_MAX);
}

/** Tạo ghi chú cho một hoạt động (lý do và thời lượng). */
function itemNotes(item: NormalizedAiItem, language: Locale): string {
  const duration =
    language === "en"
      ? `About ${item.durationMinutes} min.`
      : `Khoảng ${item.durationMinutes} phút.`;
  return truncate(item.reason ? `${item.reason} ${duration}` : duration, ITEM_NOTES_MAX);
}

/** Gộp tóm tắt và mẹo của AI thành ghi chú chuyến đi. */
function tripNotes(ai: NormalizedAiPlanDraft): string | undefined {
  const parts = [ai.summary, ...ai.tips.map((tip) => `• ${tip}`)].filter(Boolean);
  const notes = truncate(parts.join("\n"), TRIP_NOTES_MAX);
  return notes || undefined;
}

/**
 * Turns a normalized AI draft plus one geocode per item into the draft DTO: drops stops that
 * were not found or lie outside the destination's radius, merges repeated places into one key,
 * and numbers places `place_1..N` and items 0..n-1 per day.
 */
/** Dựng bản nháp lịch trình từ kết quả AI và tọa độ tìm được. */
export function buildPlanDraft(input: BuildPlanDraftInput): BuildPlanDraftResult {
  const { request, destination, ai, geocodes } = input;
  // Vietnamese when absent, like the prompt (plan 41 L23).
  const language = request.language ?? "vi";
  const radiusKm = regionRadiusKm(destination.extent, input.radius);
  const places: PublicPlanSnapshotPlaceV1[] = [];
  const keyByIdentity = new Map<string, string>();
  const dropped: PlanDraftDto["dropped"] = [];
  const emptyDays: number[] = [];
  const interestCoverage: Record<string, number> = Object.fromEntries(
    request.interests.map((interest) => [interest, 0]),
  );
  let proposedItemCount = 0;
  let keptItemCount = 0;

  const days = ai.days.map((day, dayPosition) => {
    const items: PublicPlanSnapshotV1["days"][number]["items"] = [];
    for (const [itemPosition, item] of day.items.entries()) {
      proposedItemCount += 1;
      const geocode = geocodes[dayPosition]?.[itemPosition] ?? { status: "NOT_FOUND" };
      if (geocode.status === "NOT_FOUND") {
        dropped.push({ dayIndex: day.dayIndex, name: readableName(item), reason: "NOT_FOUND" });
        continue;
      }
      if (distanceKm(destination, geocode.place) > radiusKm) {
        dropped.push({ dayIndex: day.dayIndex, name: readableName(item), reason: "TOO_FAR" });
        continue;
      }
      const { place } = geocode;
      const identity = `${item.name.toLocaleLowerCase()}|${place.latitude.toFixed(4)}|${place.longitude.toFixed(4)}`;
      let key = keyByIdentity.get(identity);
      if (!key) {
        key = `place_${places.length + 1}`;
        keyByIdentity.set(identity, key);
        places.push({
          key,
          name: readableName(item),
          address: place.address ? truncate(place.address, ADDRESS_MAX) : null,
          latitude: place.latitude,
          longitude: place.longitude,
          category:
            item.category ?? (place.category ? truncate(place.category, CATEGORY_MAX) : null),
        });
      }
      items.push({
        placeKey: key,
        order: items.length,
        startTime: item.startTime,
        notes: itemNotes(item, language),
      });
      keptItemCount += 1;
      for (const interest of item.interests) {
        if (interest in interestCoverage) interestCoverage[interest] += 1;
      }
    }
    if (items.length === 0) emptyDays.push(day.dayIndex);
    return { dayIndex: day.dayIndex, notes: day.theme || null, items };
  });

  const notes = tripNotes(ai);
  return {
    draft: {
      title:
        ai.title ||
        (language === "en"
          ? `${request.days} ${request.days === 1 ? "day" : "days"} in ${destination.name}`
          : `${request.days} ngày ở ${destination.name}`),
      destination: destination.name,
      durationDays: ai.days.length,
      snapshot: { schemaVersion: 1, ...(notes ? { notes } : {}), places, days },
      dropped,
      emptyDays,
      interestCoverage,
      generatedAt: input.generatedAt.toISOString(),
    },
    proposedItemCount,
    keptItemCount,
  };
}

/**
 * False only when no stop survived. Plan 35 F-D5 removed the half-of-the-stops floor of plan 29
 * §5.4: a draft with any stop is shown, with the stops that were dropped listed beside it.
 */
/** Bản nháp dùng được khi còn ít nhất một điểm dừng. */
export function isPlanDraftUsable(result: Pick<BuildPlanDraftResult, "keptItemCount">): boolean {
  return result.keptItemCount > 0;
}

// ---------------------------------------------------------------------------------------------
// Create Trip from draft (plan §6.1). The client sends the snapshot back, so it is checked again.

export const planDraftSnapshotSchema = publicPlanSnapshotV1Schema.superRefine(
  (snapshot, context) => {
    /** Thêm một lỗi kiểm tra vào danh sách lỗi. */
    const issue = (message: string, path: (string | number)[] = []) =>
      context.addIssue({ code: "custom", message, path });

    if (snapshot.days.length > PLAN_DRAFT_MAX_DAYS) {
      issue(`A draft has at most ${PLAN_DRAFT_MAX_DAYS} days.`, ["days"]);
    }
    if (snapshot.places.length > PLAN_DRAFT_MAX_PLACES) {
      issue(`A draft has at most ${PLAN_DRAFT_MAX_PLACES} places.`, ["places"]);
    }
    if (snapshot.notes && snapshot.notes.length > TRIP_NOTES_MAX)
      issue("Notes are too long.", ["notes"]);

    const keys = new Set<string>();
    for (const [index, place] of snapshot.places.entries()) {
      const path = ["places", index];
      if (keys.has(place.key)) issue("Place keys must be unique.", [...path, "key"]);
      keys.add(place.key);
      if (place.name.trim().length === 0 || place.name.length > NAME_MAX) {
        issue(`Place name must be 1–${NAME_MAX} characters.`, [...path, "name"]);
      }
      if (place.address && place.address.length > ADDRESS_MAX) {
        issue("Address is too long.", [...path, "address"]);
      }
      if (place.category && place.category.length > CATEGORY_MAX) {
        issue("Category is too long.", [...path, "category"]);
      }
      if (Math.abs(place.latitude) > 90 || Math.abs(place.longitude) > 180) {
        issue("Coordinates are out of range.", path);
      }
    }

    for (const [dayPosition, day] of snapshot.days.entries()) {
      const path = ["days", dayPosition];
      if (day.dayIndex !== dayPosition + 1)
        issue("Days must be numbered 1..N.", [...path, "dayIndex"]);
      if (day.notes && day.notes.length > DAY_NOTES_MAX)
        issue("Day notes are too long.", [...path, "notes"]);
      if (day.items.length > PLAN_DRAFT_MAX_ITEMS_PER_DAY) {
        issue(`A day has at most ${PLAN_DRAFT_MAX_ITEMS_PER_DAY} stops.`, [...path, "items"]);
      }
      for (const [itemPosition, item] of day.items.entries()) {
        const itemPath = [...path, "items", itemPosition];
        if (item.order !== itemPosition)
          issue("Stops must be ordered 0..n-1.", [...itemPath, "order"]);
        if (!keys.has(item.placeKey))
          issue("Stop refers to an unknown place.", [...itemPath, "placeKey"]);
        if (item.notes && item.notes.length > ITEM_NOTES_MAX) {
          issue("Stop notes are too long.", [...itemPath, "notes"]);
        }
      }
    }
  },
);

export const createTripFromDraftSchema = z.strictObject({
  title: z.string().trim().min(1).max(NAME_MAX),
  destination: z.string().trim().min(1).max(120),
  snapshot: planDraftSnapshotSchema,
  startDate: clonePublicPlanSchema.shape.startDate,
  name: clonePublicPlanSchema.shape.name,
  currency: clonePublicPlanSchema.shape.currency,
});

export type CreateTripFromDraftRequest = z.input<typeof createTripFromDraftSchema>;
export type CreateTripFromDraftInput = z.output<typeof createTripFromDraftSchema>;

// ---------------------------------------------------------------------------------------------
// Progress stream (plan 36 G4, G-D8). Sent as NDJSON when the request asks for
// `Accept: application/x-ndjson`; without it the route answers one JSON draft as before.

export const PLAN_DRAFT_STREAM_CONTENT_TYPE = "application/x-ndjson";

export type PlanDraftProgress =
  /** The destination is known (looked up, or the picked suggestion). */
  | { type: "destination" }
  /** The AI answered with `stops` places to check on the map. */
  | { type: "ai"; stops: number }
  /** `checked` of `total` places have been looked up on the map. */
  | { type: "places"; checked: number; total: number };

export type PlanDraftStreamEvent =
  | PlanDraftProgress
  | { type: "done"; draft: PlanDraftDto }
  /** The same status, code and message as the JSON error answer. */
  | { type: "error"; status: number; code: string; message: string };
