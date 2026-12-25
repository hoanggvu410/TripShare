import "server-only";

import { z } from "zod";

import type {
  DestinationSuggestionDto,
  PlaceSearchResponseDto,
  PlaceSearchResultDto,
} from "@/modules/planning/domain/dto";
import type { PlaceSearchQueryInput } from "@/modules/planning/domain/validation";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { prisma } from "@/shared/db";
import {
  CATEGORY_MAX_LENGTH,
  CITY_PLACE_VALUES,
  LOCALITY_PLACE_VALUES,
  NAME_MAX_LENGTH,
  REGION_PLACE_VALUES,
  distanceBetweenKm,
  isNonLatinName,
  isValidCoordinate,
  joinAddress,
  sameText,
  truncate,
} from "@/modules/planning/server/geocode-common";
import {
  classifyLocationIq,
  classifyPhotonTags,
  pickSuggestions,
  type SuggestEntry,
} from "@/modules/planning/server/destination-suggest";
import {
  LocationIqUnavailable,
  locationIqCandidates,
  locationIqDestinations,
  locationIqPlaces,
} from "@/modules/planning/server/locationiq-client";
import {
  getAuthEnvironment,
  getGeocodingEnvironment,
  getLocationIqEnvironment,
} from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import { RATE_LIMITS, consumeRateLimit, type RateLimitRule } from "@/shared/http/rate-limit";

export const PLACE_SEARCH_LIMIT = 5;
const UPSTREAM_TIMEOUT_MS = 5_000;
/**
 * Photon timeout when another source can answer (plan 35 F-D2). A healthy Photon took 1–2 s in
 * plan 34's E1; on 2026-11-12 eight fallbacks each waited the full 5 s for nothing.
 */
export const PHOTON_BACKED_TIMEOUT_MS = 3_000;
const UPSTREAM_REVALIDATE_SECONDS = 86_400;
const USER_AGENT_PRODUCT = "TripShare/0.1";

const photonFeatureSchema = z.object({
  geometry: z.object({
    coordinates: z.tuple([z.number(), z.number()], z.number()),
  }),
  properties: z.preprocess((value) => value ?? {}, z.record(z.string(), z.unknown())),
});

const photonResponseSchema = z.object({ features: z.array(z.unknown()) });

const PHOTON_TEXT_FIELDS = [
  "name",
  "street",
  "housenumber",
  "district",
  "city",
  "state",
  "country",
  "countrycode",
  "osm_value",
] as const;

type PhotonProperties = Partial<Record<(typeof PHOTON_TEXT_FIELDS)[number], string>>;

/** Keeps only non-blank string values of the Photon properties this mapper uses. */
/** Lấy các trường chữ của kết quả Photon. */
function textProperties(raw: Record<string, unknown>): PhotonProperties {
  const properties: PhotonProperties = {};
  for (const field of PHOTON_TEXT_FIELDS) {
    const value = raw[field];
    if (typeof value === "string" && value.trim()) properties[field] = value.trim();
  }
  return properties;
}

/** Tạo lỗi tìm địa điểm tạm thời không dùng được. */
function geocodingUnavailable(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Place search is temporarily unavailable.",
    status: 503,
  });
}

/** Ghép tên đường và số nhà. */
function streetLine(properties: PhotonProperties): string | undefined {
  if (!properties.street) return undefined;
  return [properties.street, properties.housenumber].filter(Boolean).join(" ");
}

/** Maps one Photon GeoJSON feature to a result, or `null` when it cannot become a Place. */
/** Đổi một kết quả Photon sang kết quả tìm địa điểm. */
export function mapPhotonFeature(feature: unknown): PlaceSearchResultDto | null {
  const parsed = photonFeatureSchema.safeParse(feature);
  if (!parsed.success) return null;

  const [longitude, latitude] = parsed.data.geometry.coordinates;
  if (!isValidCoordinate(latitude, longitude)) return null;

  const properties = textProperties(parsed.data.properties);
  const rawName = properties.name ?? streetLine(properties) ?? properties.city;
  if (!rawName) return null;
  const name = truncate(rawName, NAME_MAX_LENGTH);

  const category = properties.osm_value?.replace(/_/g, " ").trim();
  return {
    name,
    address: joinAddress(
      [
        streetLine(properties),
        properties.district,
        properties.city,
        properties.state,
        properties.country,
      ],
      rawName,
    ),
    latitude,
    longitude,
    category: category ? truncate(category, CATEGORY_MAX_LENGTH) : null,
  };
}

/**
 * Bounding box in degrees. Same shape as community's `GeoExtent` (plan 29 §6.1), declared here
 * because planning must not depend on community.
 */
export interface GeocodeExtent {
  west: number;
  south: number;
  east: number;
  north: number;
}

// Photon puts `extent` on features built from OSM ways and relations (for example a province),
// as [minLon, maxLat, maxLon, minLat]; a city stored as a node has none. Order checked against a
// real response for "Lam Dong" (2026-10-25): [107.2061286, 12.8125186, 109.4019255, 9.3780225].
const photonExtentSchema = z.object({
  properties: z.object({
    extent: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  }),
});

/** The feature's bounding box, or `null` when it is absent or not usable. */
/** Lấy khung vùng từ kết quả Photon. */
export function mapPhotonExtent(feature: unknown): GeocodeExtent | null {
  const parsed = photonExtentSchema.safeParse(feature);
  if (!parsed.success) return null;
  const [west, north, east, south] = parsed.data.properties.extent;
  // West may exceed east for a box across the antimeridian; south above north is malformed.
  if (!isValidCoordinate(south, west) || !isValidCoordinate(north, east) || south > north) {
    return null;
  }
  return { west, south, east, north };
}

interface UsableFeature {
  result: PlaceSearchResultDto;
  feature: unknown;
}

/** Up to `limit` mappable features, deduped by name and coordinates rounded to five decimals. */
/** Lọc các kết quả Photon dùng được. */
function usablePhotonFeatures(body: unknown, limit: number = PLACE_SEARCH_LIMIT): UsableFeature[] {
  const parsed = photonResponseSchema.safeParse(body);
  if (!parsed.success) throw geocodingUnavailable();

  const usable: UsableFeature[] = [];
  const seen = new Set<string>();
  for (const feature of parsed.data.features) {
    const result = mapPhotonFeature(feature);
    if (!result) continue;
    const key = `${result.name}|${result.latitude.toFixed(5)}|${result.longitude.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    usable.push({ result, feature });
    if (usable.length === limit) break;
  }
  return usable;
}

/** Normalizes a Photon response body; throws GEOCODING_UNAVAILABLE when the shape is wrong. */
/** Chuẩn hóa phản hồi Photon. */
export function mapPhotonResponse(body: unknown): PlaceSearchResultDto[] {
  return usablePhotonFeatures(body).map(({ result }) => result);
}

/** Tạo URL gọi Photon. */
function photonUrl(
  query: PlaceSearchQueryInput,
  limit: number = PLACE_SEARCH_LIMIT,
  lang?: "en",
): string {
  const base = getGeocodingEnvironment().GEOCODING_BASE_URL.replace(/\/+$/, "");
  // Without `lang` Photon keeps local names (Vietnamese stays "Chùa Cầu"). Only destination
  // suggestions ask for English, so Tokyo is not shown as 東京都 (user decision 2026-11-07).
  const params = new URLSearchParams({ q: query.q, limit: String(limit) });
  if (lang) params.set("lang", lang);
  if (query.lat !== undefined && query.lon !== undefined) {
    params.set("lat", String(query.lat));
    params.set("lon", String(query.lon));
  }
  return `${base}/api/?${params.toString()}`;
}

/**
 * Photon circuit breaker (plan 35 F-D2): after `failures` Photon failures in a row, callers that
 * have another source (the fallback after LocationIQ, destination suggestions, place search) skip
 * Photon for `openMs`. A success closes it. Kept per server instance; without LocationIQ there is
 * no other source and Photon is always called.
 */
export const PHOTON_BREAKER = { failures: 2, openMs: 60_000 };
const photonHealth = { failures: 0, openUntil: 0 };

/** For tests. */
/** Đặt lại bộ ngắt mạch Photon (cho test). */
export function resetPhotonBreaker(): void {
  photonHealth.failures = 0;
  photonHealth.openUntil = 0;
}

/** Kiểm tra đang tạm ngừng gọi Photon vì lỗi liên tục. */
function photonBreakerOpen(): boolean {
  return Date.now() < photonHealth.openUntil;
}

/** Ghi nhận một lần Photon lỗi và tạo lỗi trả về. */
function photonFailed(): AppError {
  photonHealth.failures += 1;
  if (photonHealth.failures >= PHOTON_BREAKER.failures) {
    photonHealth.openUntil = Date.now() + PHOTON_BREAKER.openMs;
  }
  return geocodingUnavailable();
}

/** Gọi Photon có giới hạn thời gian. */
async function fetchPhoton(url: string, timeoutMs: number = UPSTREAM_TIMEOUT_MS): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": `${USER_AGENT_PRODUCT} (+${getAuthEnvironment().APP_URL})`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
      // Next Data Cache: identical searches are served for a day; only 200 responses are stored.
      next: { revalidate: UPSTREAM_REVALIDATE_SECONDS },
    });
  } catch {
    throw photonFailed();
  }
  if (!response.ok) throw photonFailed();
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw photonFailed();
  }
  photonHealth.failures = 0;
  return body;
}

/** Tìm địa điểm bằng LocationIQ khi Photon không trả lời được; hết hạn mức hoặc lỗi thì 503. */
async function locationIqPlaceResults(
  query: PlaceSearchQueryInput,
): Promise<PlaceSearchResultDto[]> {
  const allowed =
    (await withinDayCap(RATE_LIMITS.placeSearchLocationIqDay)) && (await withinLocationIqDayCap());
  if (!allowed) throw geocodingUnavailable();
  const bias =
    query.lat !== undefined && query.lon !== undefined
      ? { latitude: query.lat, longitude: query.lon }
      : undefined;
  try {
    const located = await locationIqPlaces(query.q, bias);
    return (located === "NO_RESULT" ? [] : located).map(
      ({ name, address, latitude, longitude, category }) => ({
        name,
        address,
        latitude,
        longitude,
        category,
      }),
    );
  } catch (error) {
    if (error instanceof LocationIqUnavailable) throw geocodingUnavailable();
    throw error;
  }
}

/** Khóa nhận ra cùng một địa điểm giữa hai lần hỏi Photon khác ngôn ngữ. */
function positionKey({ latitude, longitude }: PlaceSearchResultDto): string {
  return `${latitude.toFixed(5)}|${longitude.toFixed(5)}`;
}

/**
 * Photon results with readable names (plan 41 L23). Photon answers local names, which is right for
 * Vietnam but gives 浅草寺 in Tokyo. Only then the same search is asked in English and those results
 * are replaced; Latin-script names never change. A failed second request keeps the local names.
 */
/** Tìm bằng Photon, tên không phải chữ La-tinh được thay bằng tên tiếng Anh. */
async function photonPlaceResults(
  query: PlaceSearchQueryInput,
  timeoutMs?: number,
): Promise<PlaceSearchResultDto[]> {
  const results = mapPhotonResponse(await fetchPhoton(photonUrl(query), timeoutMs));
  if (!results.some((result) => isNonLatinName(result.name))) return results;
  try {
    const url = photonUrl(query, PLACE_SEARCH_LIMIT, "en");
    const english = new Map(
      mapPhotonResponse(await fetchPhoton(url, timeoutMs)).map((result) => [
        positionKey(result),
        result,
      ]),
    );
    return results.map((result) =>
      isNonLatinName(result.name) ? (english.get(positionKey(result)) ?? result) : result,
    );
  } catch {
    return results;
  }
}

/**
 * Searches places for an ACTIVE Trip member (any planMode). Access is checked before any upstream
 * call. Photon answers; when it fails or its breaker is open, LocationIQ autocomplete does (plan
 * 41 L-D19). An empty Photon answer is an answer: half-typed names must not use the LocationIQ
 * quota. The query is never logged.
 */
/** Tìm địa điểm để thêm vào chuyến đi. */
export async function searchPlaces(
  userId: string,
  tripId: string,
  query: PlaceSearchQueryInput,
): Promise<PlaceSearchResponseDto> {
  await prisma.$transaction((transaction) => requirePlanAccess(transaction, userId, tripId));
  if (!locationIqEnabled()) {
    return { results: await photonPlaceResults(query) };
  }
  const startedAt = Date.now();
  let reason: PhotonFallbackReason = "photon_skipped";
  if (!photonBreakerOpen()) {
    try {
      return { results: await photonPlaceResults(query, PHOTON_BACKED_TIMEOUT_MS) };
    } catch {
      reason = "photon_failed";
    }
  }
  const results = await locationIqPlaceResults(query);
  logPhotonFallback("place_search", startedAt, reason);
  return { results };
}

/**
 * Coarse kind of a geocoded feature, for choosing a trip destination (AI-01 plan drafts):
 * `region` = state, province, region, county, country or any boundary relation; `city` = city,
 * town or municipality; `locality` = smaller settlements and city parts (village, suburb, ...);
 * `other` = everything else (POIs, roads, buildings).
 */
export type GeocodePlaceKind = "region" | "city" | "locality" | "other";

// Photon's own `type` (house, street, locality, district, city, county, state, country, other),
// used when the OSM tag says nothing about the kind.
const REGION_PHOTON_TYPES = new Set(["state", "county", "country"]);
const LOCALITY_PHOTON_TYPES = new Set(["locality", "district"]);

const photonKindSchema = z.object({
  properties: z.object({
    osm_key: z.string().optional().catch(undefined),
    osm_value: z.string().optional().catch(undefined),
    type: z.string().optional().catch(undefined),
  }),
});

/** Kind from `osm_key`/`osm_value`, then Photon's `type`; `other` when neither tells. */
/** Xác định loại địa điểm của kết quả Photon. */
export function mapPhotonPlaceKind(feature: unknown): GeocodePlaceKind {
  const parsed = photonKindSchema.safeParse(feature);
  if (!parsed.success) return "other";
  const { osm_key: key, osm_value: value, type } = parsed.data.properties;
  // Administrative and historic boundaries (e.g. "Tỉnh Hà Giang", boundary=historic) are regions.
  if (key === "boundary") return "region";
  if (key === "place" && value) {
    if (REGION_PLACE_VALUES.has(value)) return "region";
    if (CITY_PLACE_VALUES.has(value)) return "city";
    if (LOCALITY_PLACE_VALUES.has(value)) return "locality";
  }
  if (type === "city") return "city";
  if (type && REGION_PHOTON_TYPES.has(type)) return "region";
  if (type && LOCALITY_PHOTON_TYPES.has(type)) return "locality";
  return "other";
}

/** Where a feature lies, from Photon's `countrycode`, `state` and `country` (wave A). */
export interface GeocodeArea {
  /** ISO 3166-1 alpha-2 in upper case (Photon sends e.g. "VN"), or null when absent or malformed. */
  countryCode: string | null;
  state: string | null;
  country: string | null;
}

const photonPropertiesSchema = z.object({
  properties: z.preprocess((value) => value ?? {}, z.record(z.string(), z.unknown())),
});

/** The feature's country code, state and country; nulls when Photon leaves them out. */
/** Lấy tỉnh, quốc gia của kết quả Photon. */
export function mapPhotonArea(feature: unknown): GeocodeArea {
  const parsed = photonPropertiesSchema.safeParse(feature);
  const properties = parsed.success ? textProperties(parsed.data.properties) : {};
  const code = properties.countrycode?.toUpperCase();
  return {
    countryCode: code && /^[A-Z]{2}$/.test(code) ? code : null,
    state: properties.state ?? null,
    country: properties.country ?? null,
  };
}

const GEOCODE_QUERY_MAX_LENGTH = 200;

/** Chuẩn hóa chuỗi tìm kiếm. */
function normalizedQuery(query: string): string {
  return truncate(query.replace(/\s+/g, " ").trim(), GEOCODE_QUERY_MAX_LENGTH);
}

export interface GeocodeCandidate extends PlaceSearchResultDto, GeocodeArea {
  extent: GeocodeExtent | null;
  kind: GeocodePlaceKind;
}

/** Đổi kết quả thành ứng viên tọa độ. */
function toCandidate({ result, feature }: UsableFeature): GeocodeCandidate {
  return {
    ...result,
    ...mapPhotonArea(feature),
    extent: mapPhotonExtent(feature),
    kind: mapPhotonPlaceKind(feature),
  };
}

/** Tìm tọa độ bằng Photon. */
async function photonCandidates(
  q: string,
  bias?: { latitude: number; longitude: number },
  timeoutMs?: number,
): Promise<GeocodeCandidate[]> {
  const body = await fetchPhoton(
    photonUrl(bias ? { q, lat: bias.latitude, lon: bias.longitude } : { q }),
    timeoutMs,
  );
  return usablePhotonFeatures(body).map(toCandidate);
}

export type GeocodeSource = "locationiq" | "photon" | "photon_fallback";
export type GeocodeFallbackReason = "unavailable" | "day_cap" | "no_result" | "outside_radius";

/** What happened beyond the first request of one lookup (plan 35 F-D7). */
export interface GeocodeOutcome {
  source: GeocodeSource;
  /** The second LocationIQ query: it gave the answer, it did not, or it was not tried. */
  alternate: "found" | "missed" | null;
  /** The Photon fallback after LocationIQ: it failed, or the breaker skipped it; null otherwise. */
  photon: "failed" | "skipped" | null;
}

export interface GeocodeOptions {
  /** With `bias`: LocationIQ results all farther than this from `bias` also try Photon. */
  withinKm?: number;
  /** Told which source answered (plan-draft log counts). */
  onSource?: (source: GeocodeSource) => void;
  /**
   * Other ways to write the same place (a draft stop's local name, with and without the
   * destination; plan 35 F-D1, F-D8). Asked of LocationIQ in order when the queries before find
   * nothing usable, before Photon.
   */
  alternateQueries?: string[];
  /** Awaited before each alternate request, for the caller's pacing (2 requests/second). */
  beforeAlternate?: () => Promise<void>;
  onOutcome?: (outcome: GeocodeOutcome) => void;
}

/** One line per lookup, without the query (plan 34 §4.3, plan 35 F-D7). */
/** Ghi log một lần tìm tọa độ. */
function logGeocode(
  source: GeocodeSource,
  startedAt: number,
  reason?: GeocodeFallbackReason,
  detail: Pick<GeocodeOutcome, "alternate" | "photon"> = { alternate: null, photon: null },
) {
  console.info(
    JSON.stringify({
      level: "info",
      event: "geocode",
      source,
      ...(reason ? { reason } : {}),
      ...(detail.alternate === "found" ? { via: "name" } : {}),
      ...(detail.photon ? { photon: detail.photon } : {}),
      durationMs: Date.now() - startedAt,
    }),
  );
}

/** LocationIQ is on with a key; a broken LOCATIONIQ_* setting turns it off (logged), like env:ai. */
/** Kiểm tra có bật LocationIQ. */
function locationIqEnabled(): boolean {
  try {
    return Boolean(getLocationIqEnvironment().LOCATIONIQ_API_KEY);
  } catch (error) {
    logUnexpectedError(error, { route: "env:locationiq" });
    return false;
  }
}

/** Counts one LocationIQ request against a global day cap; a counter fault allows it. */
/** Kiểm tra còn trong một hạn mức ngày. */
async function withinDayCap(rule: RateLimitRule): Promise<boolean> {
  try {
    return (await consumeRateLimit(rule, "global")).allowed;
  } catch {
    return true;
  }
}

/** Kiểm tra còn trong hạn mức ngày chung của LocationIQ. */
function withinLocationIqDayCap(): Promise<boolean> {
  return withinDayCap(RATE_LIMITS.geocodeLocationIqDay);
}

/** Xác định lý do phải chuyển sang Photon. */
function fallbackReason(
  located: GeocodeCandidate[] | "NO_RESULT",
  bias: { latitude: number; longitude: number } | undefined,
  withinKm: number | undefined,
): GeocodeFallbackReason | null {
  if (located === "NO_RESULT" || located.length === 0) return "no_result";
  if (bias && withinKm !== undefined) {
    const near = located.some((candidate) => distanceBetweenKm(bias, candidate) <= withinKm);
    if (!near) return "outside_radius";
  }
  return null;
}

/**
 * The usable matches for a free-text query (up to five), without Trip access (AI-01 plan drafts,
 * Wave C assistant cards). Wave E (plan 34 §4.3): LocationIQ when LOCATIONIQ_API_KEY is set and
 * the day cap allows; Photon otherwise, or when LocationIQ fails, finds nothing, or (with
 * `withinKm`) finds nothing near `bias`. Plan 35 §4.1: before that Photon fallback LocationIQ is
 * asked `options.alternateQueries`, and the fallback has a shorter timeout and a circuit breaker.
 * `bias` ranks results near a point. Empty when nothing matches or the query is blank; a Photon
 * failure on the Photon path throws GEOCODING_UNAVAILABLE. The query is never logged.
 */
/** Tìm tọa độ: LocationIQ trước, Photon dự phòng. */
export async function geocodeCandidates(
  query: string,
  bias?: { latitude: number; longitude: number },
  options: GeocodeOptions = {},
): Promise<GeocodeCandidate[]> {
  const q = normalizedQuery(query);
  if (!q) return [];
  const startedAt = Date.now();
  /** Ghi log và trả kết quả tìm tọa độ. */
  const answer = (
    source: GeocodeSource,
    candidates: GeocodeCandidate[],
    reason?: GeocodeFallbackReason,
    detail: Pick<GeocodeOutcome, "alternate" | "photon"> = { alternate: null, photon: null },
  ) => {
    logGeocode(source, startedAt, reason, detail);
    options.onSource?.(source);
    options.onOutcome?.({ source, ...detail });
    return candidates;
  };

  if (!locationIqEnabled()) {
    return answer("photon", await photonCandidates(q, bias));
  }
  if (!(await withinLocationIqDayCap())) {
    return answer("photon_fallback", await photonCandidates(q, bias), "day_cap");
  }

  let located: GeocodeCandidate[] | "NO_RESULT";
  try {
    located = await locationIqCandidates(q, bias);
  } catch (error) {
    if (!(error instanceof LocationIqUnavailable)) throw error;
    return answer("photon_fallback", await photonCandidates(q, bias), "unavailable");
  }

  const reason = fallbackReason(located, bias, options.withinKm);
  const kept = located === "NO_RESULT" ? [] : located;
  if (reason === null) return answer("locationiq", kept);

  // The same place written another way, still on LocationIQ. Its own failure counts as a miss.
  let alternate: GeocodeOutcome["alternate"] = null;
  const asked = [q];
  for (const raw of options.alternateQueries ?? []) {
    const next = normalizedQuery(raw);
    if (!next || asked.some((earlier) => sameText(earlier, next))) continue;
    if (!(await withinLocationIqDayCap())) break;
    asked.push(next);
    await options.beforeAlternate?.();
    alternate = "missed";
    try {
      const relocated = await locationIqCandidates(next, bias);
      if (relocated !== "NO_RESULT" && fallbackReason(relocated, bias, options.withinKm) === null) {
        return answer("locationiq", relocated, reason, { alternate: "found", photon: null });
      }
    } catch (error) {
      if (!(error instanceof LocationIqUnavailable)) throw error;
    }
  }

  // LocationIQ answered, so a Photon failure here keeps LocationIQ's (possibly empty) answer.
  let photon: GeocodeCandidate[] = [];
  let photonState: GeocodeOutcome["photon"] = null;
  if (photonBreakerOpen()) {
    photonState = "skipped";
  } else {
    try {
      photon = await photonCandidates(q, bias, PHOTON_BACKED_TIMEOUT_MS);
    } catch {
      photonState = "failed";
    }
  }
  const detail = { alternate, photon: photonState };
  return photon.length > 0
    ? answer("photon_fallback", photon, reason, detail)
    : answer("locationiq", kept, reason, detail);
}

type PhotonFallbackReason = "photon_failed" | "photon_skipped";

/** One line per typed search answered without Photon; never the query. */
/** Ghi log khi ô tìm kiếm phải dùng nguồn dự phòng. */
function logPhotonFallback(
  event: "destination_suggest" | "place_search",
  startedAt: number,
  reason: PhotonFallbackReason,
) {
  console.info(
    JSON.stringify({
      level: "info",
      event,
      source: "locationiq",
      reason,
      durationMs: Date.now() - startedAt,
    }),
  );
}

/** Destination candidates from LocationIQ autocomplete (plan 35 F-D4); 503 when it cannot answer. */
/** Gợi ý điểm đến bằng LocationIQ (có kiểm tra hạn mức). */
async function locationIqDestinationCandidates(q: string): Promise<SuggestEntry[]> {
  if (!(await withinLocationIqDayCap())) throw geocodingUnavailable();
  try {
    const located = await locationIqDestinations(q);
    return (located === "NO_RESULT" ? [] : located).map((candidate) => ({
      candidate,
      suggest: classifyLocationIq(candidate),
    }));
  } catch (error) {
    if (error instanceof LocationIqUnavailable) throw geocodingUnavailable();
    throw error;
  }
}

/** Photon first (English names); LocationIQ when Photon fails or its breaker is open. */
/** Lấy ứng viên điểm đến từ nguồn phù hợp. */
async function destinationCandidates(q: string): Promise<SuggestEntry[]> {
  const startedAt = Date.now();
  const backed = locationIqEnabled();
  if (backed && photonBreakerOpen()) {
    const candidates = await locationIqDestinationCandidates(q);
    logPhotonFallback("destination_suggest", startedAt, "photon_skipped");
    return candidates;
  }
  let body: unknown;
  try {
    body = await fetchPhoton(
      photonUrl({ q }, DESTINATION_SUGGEST_PHOTON_LIMIT, "en"),
      backed ? PHOTON_BACKED_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS,
    );
  } catch (error) {
    if (!backed) throw error;
    const candidates = await locationIqDestinationCandidates(q);
    logPhotonFallback("destination_suggest", startedAt, "photon_failed");
    return candidates;
  }
  return usablePhotonFeatures(body, DESTINATION_SUGGEST_PHOTON_LIMIT).map((usable) => {
    const tags = photonKindSchema.safeParse(usable.feature);
    return {
      candidate: toCandidate(usable),
      suggest: tags.success
        ? classifyPhotonTags(tags.data.properties.osm_key, tags.data.properties.osm_value)
        : null,
    };
  });
}

export const DESTINATION_SUGGEST_LIMIT = 5;
/**
 * Photon matches requested per suggestion query. More than the five shown, because the list
 * keeps only cities and regions and a short prefix ("Ha") also matches streets and POIs.
 */
export const DESTINATION_SUGGEST_PHOTON_LIMIT = 10;
/** Same limit as a Trip's `destination` and `planDraftDestinationPlaceSchema.name`. */
const DESTINATION_NAME_MAX_LENGTH = 120;
const DESTINATION_LABEL_MAX_LENGTH = 300;

/** "Đà Lạt · Lâm Đồng, Việt Nam": the name, then state and country unless they repeat it. */
/** Tạo tên hiển thị kèm tỉnh, quốc gia. */
export function destinationLabel(
  name: string,
  area: Pick<GeocodeArea, "state" | "country">,
): string {
  const context: string[] = [];
  for (const part of [area.state, area.country]) {
    if (!part || sameText(part, name) || context.some((kept) => sameText(kept, part))) continue;
    context.push(part);
  }
  const label = context.length > 0 ? `${name} · ${context.join(", ")}` : name;
  return truncate(label, DESTINATION_LABEL_MAX_LENGTH);
}

/** A city or region (countries count as regions) as a suggestion; `null` for any other kind. */
/** Đổi ứng viên thành gợi ý điểm đến. */
export function toDestinationSuggestion(
  candidate: GeocodeCandidate,
): DestinationSuggestionDto | null {
  if (candidate.kind !== "region" && candidate.kind !== "city") return null;
  const name = truncate(candidate.name, DESTINATION_NAME_MAX_LENGTH);
  return {
    name,
    label: destinationLabel(name, candidate),
    countryCode: candidate.countryCode,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    extent: candidate.extent,
    kind: candidate.kind,
  };
}

/**
 * Up to five city/region suggestions for a destination field (wave A, plan 30 §4.3), in
 * the geocoder's order, without Trip access; the route checks the user and rate limit first.
 * Photon answers; when it fails or its breaker is open, LocationIQ autocomplete does (plan 35
 * F-D4). Plan 36 §4.1: only settlements, regions, islands and bays; names that do not contain
 * what was typed and wards are dropped; candidates naming the same place are merged (widest
 * extent). Suggestions with the same label are shown once. GEOCODING_UNAVAILABLE when no source
 * can answer. The query is never logged.
 */
/** Gợi ý điểm đến khi người dùng đang gõ. */
export async function suggestDestinations(query: string): Promise<DestinationSuggestionDto[]> {
  const q = normalizedQuery(query);
  if (!q) return [];
  const suggestions: DestinationSuggestionDto[] = [];
  const labels = new Set<string>();
  const picked = pickSuggestions(
    await destinationCandidates(q),
    q,
    DESTINATION_SUGGEST_PHOTON_LIMIT,
  );
  for (const { candidate, kind, extent } of picked) {
    const suggestion = toDestinationSuggestion({ ...candidate, kind, extent });
    if (!suggestion) continue;
    const key = suggestion.label.toLocaleLowerCase();
    if (labels.has(key)) continue;
    labels.add(key);
    suggestions.push(suggestion);
    if (suggestions.length === DESTINATION_SUGGEST_LIMIT) break;
  }
  return suggestions;
}
