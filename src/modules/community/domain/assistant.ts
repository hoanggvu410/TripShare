import { z } from "zod";

/** Plan 32 C-D3, C-D11. */
export const ASSISTANT_MESSAGE_MAX_LENGTH = 1000;
export const ASSISTANT_HISTORY_MAX_MESSAGES = 10;
export const ASSISTANT_MAX_PLACES = 5;

/** Saved conversations (plan 41 L24). */
export const ASSISTANT_CONVERSATIONS_MAX = 30;
export const ASSISTANT_STORED_MESSAGES_MAX = 60;
export const ASSISTANT_TITLE_MAX_LENGTH = 80;

export const assistantMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    // Assistant turns are echoed back by the client; they may be longer than a user message.
    content: z.string().trim().min(1).max(8000),
  })
  .strict();

export const assistantChatRequestSchema = z
  .object({
    /** The trip the user picked in the panel (C-D14); omitted for general questions. */
    tripId: z.string().min(1).max(64).optional(),
    /** The saved conversation this question continues (plan 41 L24). */
    conversationId: z.string().min(1).max(64).optional(),
    messages: z
      .array(assistantMessageSchema)
      .min(1)
      .max(ASSISTANT_HISTORY_MAX_MESSAGES)
      .refine(
        (messages) => messages.at(-1)?.role === "user",
        "The last message must be the user's.",
      )
      .refine(
        (messages) =>
          messages.every(
            (message) =>
              message.role !== "user" || message.content.length <= ASSISTANT_MESSAGE_MAX_LENGTH,
          ),
        `A message can be at most ${ASSISTANT_MESSAGE_MAX_LENGTH} characters.`,
      ),
  })
  .strict();

export type AssistantMessage = z.output<typeof assistantMessageSchema>;
export type AssistantChatRequest = z.output<typeof assistantChatRequestSchema>;

/** A place the server found on the map (C-D2). */
export interface AssistantPlaceDto {
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  /** https://www.openstreetmap.org/?mlat=…&mlon=…#map=17/…/… */
  mapUrl: string;
  /** Only when the request had a tripId: the trip already has this place (C-D17). */
  alreadyInTrip?: boolean;
  /** Photon category, passed on to "Add to trip" (createPlaceSchema `category`, ≤ 80 chars). */
  category: string | null;
}

const assistantStoredPlaceSchema: z.ZodType<AssistantPlaceDto> = z.object({
  name: z.string(),
  address: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  mapUrl: z.string(),
  alreadyInTrip: z.boolean().optional(),
  category: z.string().nullable(),
});

/** Shape of `AssistantConversation.messages`. */
export const assistantStoredMessagesSchema = z.array(
  z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
    places: z.array(assistantStoredPlaceSchema),
  }),
);
export type AssistantStoredMessage = z.output<typeof assistantStoredMessagesSchema>[number];

export interface AssistantConversationSummaryDto {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AssistantConversationDto extends AssistantConversationSummaryDto {
  /** The trip it was about; null for general questions and after the trip was deleted. */
  tripId: string | null;
  messages: AssistantStoredMessage[];
}

/** Trip data limits (C-D18). */
export const ASSISTANT_TRIP_MAX_PLACES = 80;
export const ASSISTANT_TRIP_MAX_DAYS = 30;
export const ASSISTANT_TRIP_MAX_ITEMS_PER_DAY = 15;
export const ASSISTANT_TRIP_NOTE_MAX = 200;
export const ASSISTANT_TRIP_CONTEXT_MAX_CHARS = 12_000;
/** Same place when within this distance (C-D17). */
export const ASSISTANT_SAME_PLACE_METERS = 75;

/** What the assistant may read about one trip (C-D3). Never expenses, members, comments or emails. */
export interface AssistantTripContext {
  tripId: string;
  name: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  places: Array<{
    name: string;
    address: string | null;
    category: string | null;
    latitude: number;
    longitude: number;
  }>;
  days: Array<{
    dayIndex: number;
    date: string;
    notes: string | null;
    items: Array<{ place: string; startTime: string | null; notes: string | null }>;
  }>;
  truncated: boolean;
}

/** One line of the NDJSON response body (C-D8), in this order: delta*, places?, done | error. */
export type AssistantStreamEvent =
  | { type: "delta"; text: string }
  | { type: "places"; places: AssistantPlaceDto[] }
  /** The turn is stored; the next question sends this id (plan 41 L24). */
  | { type: "saved"; conversationId: string }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

/** Place mention written by the model: [[Name|Area]] (area optional: [[Name]]). */
const PLACE_MARKER = /\[\[([^[\]|\n]{1,120})(?:\|([^[\]\n]{1,120}))?\]\]/g;

export interface AssistantPlaceMention {
  name: string;
  area: string | null;
}

/** Distinct mentions in order of appearance, at most ASSISTANT_MAX_PLACES (case-insensitive dedupe). */
/** Tách các địa điểm được AI nhắc đến trong câu trả lời. */
export function extractPlaceMentions(text: string): AssistantPlaceMention[] {
  const mentions: AssistantPlaceMention[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(PLACE_MARKER)) {
    const name = match[1]?.trim() ?? "";
    if (!name) continue;
    const area = match[2]?.trim() || null;
    const key = `${name.toLocaleLowerCase()}|${area?.toLocaleLowerCase() ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mentions.push({ name, area });
    if (mentions.length === ASSISTANT_MAX_PLACES) break;
  }
  return mentions;
}

/**
 * Text for display while streaming: complete markers become their name; an unfinished marker at the
 * very end ("…[[Chợ H") is hidden until it completes or the stream ends. Pure; called on every delta.
 */
/** Làm sạch ký hiệu địa điểm trong câu trả lời khi đang hiển thị. */
export function renderAssistantText(text: string, streaming: boolean): string {
  let rendered = text.replace(PLACE_MARKER, (_marker, name: string) => name.trim());
  if (streaming) {
    const open = rendered.lastIndexOf("[[");
    if (open !== -1 && !rendered.includes("]]", open)) rendered = rendered.slice(0, open);
  }
  return rendered;
}

/** OpenStreetMap link for a point. */
/** Tạo link OpenStreetMap cho một tọa độ. */
export function openStreetMapUrl(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(6);
  const lon = longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

/** Normalised name for duplicate checks: NFKD, no diacritics, lower case, single spaces. */
/** Chuẩn hóa tên địa điểm (bỏ dấu, chữ thường) để so sánh. */
export function normalizePlaceName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A geocoder result is the place the assistant named only when its name says so: after
 * normalisation, the words of the shorter name are the first words of the other (so "Chợ Hàn"
 * matches "Chợ Hàn Đà Nẵng", but "Bánh mì Phượng" does not match "Bánh mì Hội An", nor "Fansipan"
 * "Đường Fansipan"); a leading word that only gives the kind of place (Bãi biển, Chùa, Hồ…) is
 * ignored, so "Mỹ Khê" matches "Bãi biển Mỹ Khê". Photon always returns the nearest thing, which is otherwise shown as a card
 * for a different place.
 */
/** Leading words that only say what kind of place it is (normalised, so "Bãi biển" is "bai bien"). */
const PLACE_TYPE_PREFIXES = [
  ["bai", "bien"],
  ["nha", "hang"],
  ["nha", "tho"],
  ["bao", "tang"],
  ["ca", "phe"],
  ["bai"],
  ["chua"],
  ["den"],
  ["dinh"],
  ["ho"],
  ["cho"],
  ["nui"],
  ["dao"],
  ["quan"],
  ["cau"],
  ["pho"],
  ["cafe"],
  ["beach"],
  ["temple"],
  ["lake"],
  ["mount"],
  ["market"],
  ["museum"],
];

/** Bỏ từ chỉ loại địa điểm ở đầu tên. */
function withoutPlaceType(words: string[]): string[] {
  const prefix = PLACE_TYPE_PREFIXES.find(
    (type) => words.length > type.length && type.every((word, index) => words[index] === word),
  );
  return prefix ? words.slice(prefix.length) : words;
}

/** Kiểm tra chuỗi từ dài có bắt đầu bằng chuỗi từ ngắn. */
function startsWithAll(long: string[], short: string[]): boolean {
  return short.length > 0 && short.length <= long.length && short.every((w, i) => long[i] === w);
}

/** Kiểm tra tên được nhắc có khớp với kết quả tìm địa điểm. */
export function placeNamesMatch(mention: string, candidate: string): boolean {
  /** Tách tên thành các từ đã chuẩn hóa. */
  const words = (name: string) =>
    normalizePlaceName(name)
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(" ")
      .filter(Boolean);
  const a = words(mention);
  const b = words(candidate);
  if (a.length === 0 || b.length === 0) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return (
    startsWithAll(long, short) || startsWithAll(withoutPlaceType(long), withoutPlaceType(short))
  );
}

/** Great-circle distance in metres (haversine). */
/** Tính khoảng cách giữa hai tọa độ theo mét. */
export function distanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const radius = 6_371_000;
  /** Đổi độ sang radian. */
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}
