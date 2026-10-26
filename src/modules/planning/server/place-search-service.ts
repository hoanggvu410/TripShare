import "server-only";

import { z } from "zod";

import type { PlaceSearchResponseDto, PlaceSearchResultDto } from "@/modules/planning/domain/dto";
import type { PlaceSearchQueryInput } from "@/modules/planning/domain/validation";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { prisma } from "@/shared/db";
import { getAuthEnvironment, getGeocodingEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";

export const PLACE_SEARCH_LIMIT = 5;
const UPSTREAM_TIMEOUT_MS = 5_000;
const UPSTREAM_REVALIDATE_SECONDS = 86_400;
const USER_AGENT_PRODUCT = "TripShare/0.1";

// Limits match createPlaceSchema so a selected result can be saved unchanged.
const NAME_MAX_LENGTH = 160;
const ADDRESS_MAX_LENGTH = 500;
const CATEGORY_MAX_LENGTH = 80;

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

/** Cuts to at most `max` UTF-16 units without leaving a lone high surrogate. */
function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  let cut = value.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

function sameText(left: string, right: string): boolean {
  return left.toLocaleLowerCase() === right.toLocaleLowerCase();
}

function streetLine(properties: PhotonProperties): string | undefined {
  if (!properties.street) return undefined;
  return [properties.street, properties.housenumber].filter(Boolean).join(" ");
}

function composeAddress(properties: PhotonProperties, name: string): string | null {
  const parts: string[] = [];
  for (const part of [
    streetLine(properties),
    properties.district,
    properties.city,
    properties.state,
    properties.country,
  ]) {
    if (!part || sameText(part, name) || parts.some((kept) => sameText(kept, part))) continue;
    parts.push(part);
  }
  return parts.length > 0 ? truncate(parts.join(", "), ADDRESS_MAX_LENGTH) : null;
}

function isValidCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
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
    address: composeAddress(properties, rawName),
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

/** Up to five mappable features, deduped by name and coordinates rounded to five decimals. */
function usablePhotonFeatures(body: unknown): UsableFeature[] {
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
    if (usable.length === PLACE_SEARCH_LIMIT) break;
  }
  return usable;
}

/** Normalizes a Photon response body; throws GEOCODING_UNAVAILABLE when the shape is wrong. */
export function mapPhotonResponse(body: unknown): PlaceSearchResultDto[] {
  return usablePhotonFeatures(body).map(({ result }) => result);
}

function photonUrl(query: PlaceSearchQueryInput): string {
  const base = getGeocodingEnvironment().GEOCODING_BASE_URL.replace(/\/+$/, "");
  // No `lang`: Photon then keeps local names (for example Vietnamese).
  const params = new URLSearchParams({ q: query.q, limit: String(PLACE_SEARCH_LIMIT) });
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

const REGION_PLACE_VALUES = new Set(["state", "province", "region", "county", "country"]);
const CITY_PLACE_VALUES = new Set(["city", "town", "municipality"]);
const LOCALITY_PLACE_VALUES = new Set([
  "village",
  "hamlet",
  "suburb",
  "quarter",
  "neighbourhood",
  "borough",
  "locality",
  "isolated_dwelling",
  "city_block",
]);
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

const GEOCODE_QUERY_MAX_LENGTH = 200;

export interface GeocodeCandidate extends PlaceSearchResultDto {
  extent: GeocodeExtent | null;
  kind: GeocodePlaceKind;
}

/**
 * The usable Photon matches for a free-text query (up to five, Photon's order), without Trip
 * access (AI-01 plan drafts). Same request, mapping, dedupe and Data Cache as `searchPlaces`;
 * `bias` ranks results near a point. Empty when nothing matches or the query is blank; Photon
 * failures throw GEOCODING_UNAVAILABLE. The query is never logged.
 */
export async function geocodeCandidates(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<GeocodeCandidate[]> {
  const q = truncate(query.replace(/\s+/g, " ").trim(), GEOCODE_QUERY_MAX_LENGTH);
  if (!q) return [];
  const body = await fetchPhoton(
    photonUrl(bias ? { q, lat: bias.latitude, lon: bias.longitude } : { q }),
  );
  return usablePhotonFeatures(body).map(({ result, feature }) => ({
    ...result,
    extent: mapPhotonExtent(feature),
    kind: mapPhotonPlaceKind(feature),
  }));
}
