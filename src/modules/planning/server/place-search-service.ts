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
  isValidCoordinate,
  joinAddress,
  sameText,
  truncate,
} from "@/modules/planning/server/geocode-common";
import {
  LocationIqUnavailable,
  locationIqCandidates,
} from "@/modules/planning/server/locationiq-client";
import {
  getAuthEnvironment,
  getGeocodingEnvironment,
  getLocationIqEnvironment,
} from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import { RATE_LIMITS, consumeRateLimit } from "@/shared/http/rate-limit";

export const PLACE_SEARCH_LIMIT = 5;
const UPSTREAM_TIMEOUT_MS = 5_000;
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
function textProperties(raw: Record<string, unknown>): PhotonProperties {
  const properties: PhotonProperties = {};
  for (const field of PHOTON_TEXT_FIELDS) {
    const value = raw[field];
    if (typeof value === "string" && value.trim()) properties[field] = value.trim();
  }
  return properties;
}

function geocodingUnavailable(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Place search is temporarily unavailable.",
    status: 503,
  });
}

function streetLine(properties: PhotonProperties): string | undefined {
  if (!properties.street) return undefined;
  return [properties.street, properties.housenumber].filter(Boolean).join(" ");
}

/** Maps one Photon GeoJSON feature to a result, or `null` when it cannot become a Place. */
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
export function mapPhotonResponse(body: unknown): PlaceSearchResultDto[] {
  return usablePhotonFeatures(body).map(({ result }) => result);
}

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

async function fetchPhoton(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": `${USER_AGENT_PRODUCT} (+${getAuthEnvironment().APP_URL})`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      // Next Data Cache: identical searches are served for a day; only 200 responses are stored.
      next: { revalidate: UPSTREAM_REVALIDATE_SECONDS },
    });
  } catch {
    throw geocodingUnavailable();
  }
  if (!response.ok) throw geocodingUnavailable();
  try {
    return await response.json();
  } catch {
    throw geocodingUnavailable();
  }
}

/**
 * Searches Photon for an ACTIVE Trip member (any planMode). Access is checked before any
 * upstream call. The query is never logged.
 */
export async function searchPlaces(
  userId: string,
  tripId: string,
  query: PlaceSearchQueryInput,
): Promise<PlaceSearchResponseDto> {
  await prisma.$transaction((transaction) => requirePlanAccess(transaction, userId, tripId));
  return { results: mapPhotonResponse(await fetchPhoton(photonUrl(query))) };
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

function normalizedQuery(query: string): string {
  return truncate(query.replace(/\s+/g, " ").trim(), GEOCODE_QUERY_MAX_LENGTH);
}

export interface GeocodeCandidate extends PlaceSearchResultDto, GeocodeArea {
  extent: GeocodeExtent | null;
  kind: GeocodePlaceKind;
}

function toCandidate({ result, feature }: UsableFeature): GeocodeCandidate {
  return {
    ...result,
    ...mapPhotonArea(feature),
    extent: mapPhotonExtent(feature),
    kind: mapPhotonPlaceKind(feature),
  };
}

async function photonCandidates(
  q: string,
  bias?: { latitude: number; longitude: number },
): Promise<GeocodeCandidate[]> {
  const body = await fetchPhoton(
    photonUrl(bias ? { q, lat: bias.latitude, lon: bias.longitude } : { q }),
  );
  return usablePhotonFeatures(body).map(toCandidate);
}

export type GeocodeSource = "locationiq" | "photon" | "photon_fallback";
export type GeocodeFallbackReason = "unavailable" | "day_cap" | "no_result" | "outside_radius";

export interface GeocodeOptions {
  /** With `bias`: LocationIQ results all farther than this from `bias` also try Photon. */
  withinKm?: number;
  /** Told which source answered (plan-draft log counts). */
  onSource?: (source: GeocodeSource) => void;
}

/** One line per lookup, without the query (plan 34 §4.3). */
function logGeocode(source: GeocodeSource, startedAt: number, reason?: GeocodeFallbackReason) {
  console.info(
    JSON.stringify({
      level: "info",
      event: "geocode",
      source,
      ...(reason ? { reason } : {}),
      durationMs: Date.now() - startedAt,
    }),
  );
}

/** LocationIQ is on with a key; a broken LOCATIONIQ_* setting turns it off (logged), like env:ai. */
function locationIqEnabled(): boolean {
  try {
    return Boolean(getLocationIqEnvironment().LOCATIONIQ_API_KEY);
  } catch (error) {
    logUnexpectedError(error, { route: "env:locationiq" });
    return false;
  }
}

/** Counts one LocationIQ request against the shared day cap; a counter fault allows it. */
async function withinLocationIqDayCap(): Promise<boolean> {
  try {
    return (await consumeRateLimit(RATE_LIMITS.geocodeLocationIqDay, "global")).allowed;
  } catch {
    return true;
  }
}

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
 * `withinKm`) finds nothing near `bias`. `bias` ranks results near a point. Empty when nothing
 * matches or the query is blank; a Photon failure on the Photon path throws
 * GEOCODING_UNAVAILABLE. The query is never logged.
 */
export async function geocodeCandidates(
  query: string,
  bias?: { latitude: number; longitude: number },
  options: GeocodeOptions = {},
): Promise<GeocodeCandidate[]> {
  const q = normalizedQuery(query);
  if (!q) return [];
  const startedAt = Date.now();
  const answer = (
    source: GeocodeSource,
    candidates: GeocodeCandidate[],
    reason?: GeocodeFallbackReason,
  ) => {
    logGeocode(source, startedAt, reason);
    options.onSource?.(source);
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

  // LocationIQ answered, so a Photon failure here keeps LocationIQ's (possibly empty) answer.
  const photon = await photonCandidates(q, bias).catch(() => []);
  return photon.length > 0
    ? answer("photon_fallback", photon, reason)
    : answer("locationiq", kept, reason);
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
 * Photon's order, without Trip access; the route checks the user and rate limit first. Same
 * request style, mapping and Data Cache as `geocodeCandidates`; suggestions with the same label
 * are shown once. Photon failures throw GEOCODING_UNAVAILABLE. The query is never logged.
 */
export async function suggestDestinations(query: string): Promise<DestinationSuggestionDto[]> {
  const q = normalizedQuery(query);
  if (!q) return [];
  const body = await fetchPhoton(photonUrl({ q }, DESTINATION_SUGGEST_PHOTON_LIMIT, "en"));
  const suggestions: DestinationSuggestionDto[] = [];
  const labels = new Set<string>();
  for (const usable of usablePhotonFeatures(body, DESTINATION_SUGGEST_PHOTON_LIMIT)) {
    const suggestion = toDestinationSuggestion(toCandidate(usable));
    if (!suggestion) continue;
    const key = suggestion.label.toLocaleLowerCase();
    if (labels.has(key)) continue;
    labels.add(key);
    suggestions.push(suggestion);
    if (suggestions.length === DESTINATION_SUGGEST_LIMIT) break;
  }
  return suggestions;
}
