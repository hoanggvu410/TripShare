import "server-only";

import { z } from "zod";

import {
  CATEGORY_MAX_LENGTH,
  CITY_PLACE_VALUES,
  LOCALITY_PLACE_VALUES,
  NAME_MAX_LENGTH,
  REGION_PLACE_VALUES,
  isNonLatinName,
  isValidCoordinate,
  joinAddress,
  truncate,
} from "@/modules/planning/server/geocode-common";
import type {
  GeocodeCandidate,
  GeocodeExtent,
  GeocodePlaceKind,
} from "@/modules/planning/server/place-search-service";
import { getLocationIqEnvironment } from "@/shared/env/server";

// LocationIQ forward geocoding (plan 34 §4.2). Server-only; called only through geocodeCandidates.

export const LOCATIONIQ_LIMIT = 5;
const TIMEOUT_MS = 5_000;
const REVALIDATE_SECONDS = 86_400; // free plan allows caching request–response pairs for 48 h
const VIEWBOX_DEGREES = 0.6;
/** Wait before the one retry after 429 "Rate Limited Second" (free plan: 2 requests/second). */
export const LOCATIONIQ_RETRY = { delayMs: 1_100 };

export interface LocationIqResult {
  lat: string;
  lon: string;
  display_name: string;
  class?: string;
  type?: string;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
}

/** Network error, timeout, 401/403, 5xx, 429 after the retry, or a body of the wrong shape. */
export class LocationIqUnavailable extends Error {
  readonly status: number | null;

  constructor(status: number | null) {
    super(`LocationIQ unavailable${status === null ? "" : ` (${status})`}`);
    this.name = "LocationIqUnavailable";
    this.status = status;
  }
}

const textRecord = z.preprocess(
  (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {}),
  z.record(z.string(), z.unknown()),
);

const resultSchema = z.object({
  lat: z.coerce.number(),
  lon: z.coerce.number(),
  display_name: z.string().optional().catch(undefined),
  // /v1/autocomplete only: the place's own part of display_name.
  display_place: z.string().optional().catch(undefined),
  class: z.string().optional().catch(undefined),
  type: z.string().optional().catch(undefined),
  boundingbox: z.array(z.coerce.number()).length(4).optional().catch(undefined),
  address: textRecord.optional(),
  namedetails: textRecord.optional(),
});

/** Non-blank trimmed string values only. */
/** Lấy các trường chữ từ kết quả. */
function texts(record: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(record ?? {})) {
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}

// O1 (2026-11-06, 5 real results): boundingbox is [south, north, west, east].
/** Đổi khung tọa độ của LocationIQ. */
function mapExtent(box: number[] | undefined): GeocodeExtent | null {
  if (!box) return null;
  const [south, north, west, east] = box;
  if (!isValidCoordinate(south, west) || !isValidCoordinate(north, east) || south > north) {
    return null;
  }
  return { west, south, east, north };
}

const REGION_TYPES = new Set([...REGION_PLACE_VALUES]);

/** Xác định loại địa điểm theo OpenStreetMap. */
function mapKind(osmClass: string | undefined, type: string | undefined): GeocodePlaceKind {
  if (osmClass === "boundary") return "region";
  if (!type) return "other";
  if (REGION_TYPES.has(type)) return "region";
  if (CITY_PLACE_VALUES.has(type)) return "city";
  if (osmClass === "place" && LOCALITY_PLACE_VALUES.has(type)) return "locality";
  return "other";
}

/** Maps one LocationIQ search result, or `null` when it cannot become a Place. Pure. */
/** Đổi một kết quả LocationIQ sang dạng chung. */
export function mapLocationIqResult(result: unknown): GeocodeCandidate | null {
  const parsed = resultSchema.safeParse(result);
  if (!parsed.success) return null;
  const { lat: latitude, lon: longitude } = parsed.data;
  if (!isValidCoordinate(latitude, longitude)) return null;

  const address = texts(parsed.data.address);
  const names = texts(parsed.data.namedetails);
  const firstPart = parsed.data.display_name?.split(",")[0]?.trim();
  const localName = names.name ?? (parsed.data.display_place?.trim() || firstPart || undefined);
  // Plan 41 L23: "浅草寺" → "Sensō-ji". Vietnamese and other Latin names keep the local spelling.
  const rawName =
    localName && isNonLatinName(localName) ? (names["name:en"] ?? localName) : localName;
  if (!rawName) return null;

  const road = address.road
    ? [address.road, address.house_number].filter(Boolean).join(" ")
    : undefined;
  const category = parsed.data.type?.replace(/_/g, " ").trim();
  const code = address.country_code?.toUpperCase();

  return {
    name: truncate(rawName, NAME_MAX_LENGTH),
    address: joinAddress(
      [road, address.suburb, address.city ?? address.town, address.state, address.country],
      rawName,
    ),
    latitude,
    longitude,
    category: category ? truncate(category, CATEGORY_MAX_LENGTH) : null,
    countryCode: code && /^[A-Z]{2}$/.test(code) ? code : null,
    state: address.state ?? null,
    country: address.country ?? null,
    extent: mapExtent(parsed.data.boundingbox),
    kind: mapKind(parsed.data.class, parsed.data.type),
  };
}

/** Up to `limit` usable results, deduped by name and coordinates rounded to five decimals. */
/** Đổi cả phản hồi LocationIQ sang dạng chung. */
export function mapLocationIqResponse(
  body: unknown,
  limit: number = LOCATIONIQ_LIMIT,
): GeocodeCandidate[] {
  if (!Array.isArray(body)) throw new LocationIqUnavailable(null);
  const candidates: GeocodeCandidate[] = [];
  const seen = new Set<string>();
  for (const row of body) {
    const candidate = mapLocationIqResult(row);
    if (!candidate) continue;
    const key = `${candidate.name}|${candidate.latitude.toFixed(5)}|${candidate.longitude.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
    if (candidates.length === limit) break;
  }
  return candidates;
}

/** Ưu tiên kết quả quanh một điểm (không loại kết quả ở xa). */
function biasTowards(
  params: URLSearchParams,
  bias: { latitude: number; longitude: number } | undefined,
): void {
  if (!bias) return;
  const d = VIEWBOX_DEGREES;
  params.set(
    "viewbox",
    // Rounded (~1 m) so float noise does not change the URL and its Data Cache key.
    [bias.longitude - d, bias.latitude + d, bias.longitude + d, bias.latitude - d]
      .map((value) => String(Number(value.toFixed(5))))
      .join(","),
  );
  params.set("bounded", "0");
}

/** Tạo URL tìm kiếm LocationIQ. */
function searchUrl(
  baseUrl: string,
  key: string,
  query: string,
  bias?: { latitude: number; longitude: number },
): string {
  // No `accept-language`: local names, like Photon.
  const params = new URLSearchParams({
    key,
    q: query,
    format: "json",
    limit: String(LOCATIONIQ_LIMIT),
    addressdetails: "1",
    normalizeaddress: "1",
    namedetails: "1",
    dedupe: "1",
  });
  biasTowards(params, bias);
  return `${baseUrl}/v1/search?${params.toString()}`;
}

/** Results asked of /v1/autocomplete: more than the five shown, because equal labels are merged. */
export const LOCATIONIQ_DESTINATION_LIMIT = 10;
// WF-O1 (2026-11-14, real calls on the free key): cities, towns and regions only; without
// `accept-language=en` autocomplete answers local names ("東京都"), with it "Tokyo" and "Hanoi".
// Plan 36 G-D1: islands, archipelagos and bays as well.
const DESTINATION_TAGS =
  "place:city,place:town,place:state,place:province,place:country,place:island,place:archipelago,natural:bay";

/** Tạo URL gợi ý điểm đến LocationIQ. */
function autocompleteUrl(baseUrl: string, key: string, query: string): string {
  const params = new URLSearchParams({
    key,
    q: query,
    limit: String(LOCATIONIQ_DESTINATION_LIMIT),
    tag: DESTINATION_TAGS,
    "accept-language": "en",
    dedupe: "1",
  });
  return `${baseUrl}/v1/autocomplete?${params.toString()}`;
}

/** Tạo URL tìm địa điểm khi đang gõ (mọi loại địa điểm, tên địa phương như Photon). */
function placeAutocompleteUrl(
  baseUrl: string,
  key: string,
  query: string,
  bias?: { latitude: number; longitude: number },
): string {
  const params = new URLSearchParams({
    key,
    q: query,
    limit: String(LOCATIONIQ_LIMIT),
    dedupe: "1",
  });
  biasTowards(params, bias);
  return `${baseUrl}/v1/autocomplete?${params.toString()}`;
}

/** Never logs the query or the key. */
/** Ghi log khi LocationIQ không dùng được. */
function logUnavailable(status: number | null): void {
  console.warn(JSON.stringify({ level: "warn", event: "geocode_locationiq_unavailable", status }));
}

/** Gọi LocationIQ một lần có giới hạn thời gian. */
async function requestOnce(url: string): Promise<Response> {
  try {
    return await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Next Data Cache: only 200 responses are stored.
      next: { revalidate: REVALIDATE_SECONDS },
    });
  } catch {
    logUnavailable(null);
    throw new LocationIqUnavailable(null);
  }
}

/** Kiểm tra bị giới hạn số lần gọi mỗi giây. */
async function isPerSecondLimit(response: Response): Promise<boolean> {
  try {
    const body = (await response.clone().json()) as { error?: unknown };
    return typeof body.error === "string" && /second/i.test(body.error);
  } catch {
    return false;
  }
}

/**
 * One GET with the shared rules: `"NO_RESULT"` for 404 "Unable to geocode"; a 429 "Rate Limited
 * Second" is retried once after `LOCATIONIQ_RETRY.delayMs`; every other failure throws
 * `LocationIqUnavailable`.
 */
/** Gọi LocationIQ và thử lại khi bị giới hạn. */
async function requestCandidates(
  url: string,
  limit: number,
): Promise<GeocodeCandidate[] | "NO_RESULT"> {
  let response = await requestOnce(url);
  if (response.status === 429 && (await isPerSecondLimit(response))) {
    await new Promise((resolve) => setTimeout(resolve, LOCATIONIQ_RETRY.delayMs));
    response = await requestOnce(url);
  }
  if (response.status === 404) return "NO_RESULT";
  if (!response.ok) {
    logUnavailable(response.status);
    throw new LocationIqUnavailable(response.status);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    logUnavailable(response.status);
    throw new LocationIqUnavailable(response.status);
  }
  try {
    return mapLocationIqResponse(body, limit);
  } catch (error) {
    logUnavailable(response.status);
    throw error;
  }
}

/** Lấy khóa API LocationIQ, không có thì báo lỗi. */
function requireKey(): { key: string; baseUrl: string } {
  const { LOCATIONIQ_API_KEY: key, LOCATIONIQ_BASE_URL: baseUrl } = getLocationIqEnvironment();
  if (!key) throw new LocationIqUnavailable(null);
  return { key, baseUrl };
}

/**
 * LocationIQ candidates for a normalized, non-blank query (see `requestCandidates` for the
 * failure rules). Requires LOCATIONIQ_API_KEY.
 */
/** Tìm tọa độ bằng LocationIQ. */
export async function locationIqCandidates(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<GeocodeCandidate[] | "NO_RESULT"> {
  const { key, baseUrl } = requireKey();
  return requestCandidates(searchUrl(baseUrl, key, query, bias), LOCATIONIQ_LIMIT);
}

/**
 * Cities, towns and regions matching what the user has typed so far, with English names (plan 35
 * F-D4): /v1/autocomplete, used only when Photon cannot answer destination suggestions. Same
 * failure rules as `locationIqCandidates`.
 */
/** Gợi ý điểm đến bằng LocationIQ. */
export async function locationIqDestinations(
  query: string,
): Promise<GeocodeCandidate[] | "NO_RESULT"> {
  const { key, baseUrl } = requireKey();
  return requestCandidates(autocompleteUrl(baseUrl, key, query), LOCATIONIQ_DESTINATION_LIMIT);
}

/**
 * Places of any kind matching what the user has typed so far (plan 41 L-D19): /v1/autocomplete,
 * used only when Photon cannot answer the trip's place search. Same failure rules as
 * `locationIqCandidates`.
 */
/** Tìm địa điểm khi đang gõ bằng LocationIQ. */
export async function locationIqPlaces(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<GeocodeCandidate[] | "NO_RESULT"> {
  const { key, baseUrl } = requireKey();
  return requestCandidates(placeAutocompleteUrl(baseUrl, key, query, bias), LOCATIONIQ_LIMIT);
}
