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

/** Normalizes a Photon response body; throws GEOCODING_UNAVAILABLE when the shape is wrong. */
export function mapPhotonResponse(body: unknown): PlaceSearchResultDto[] {
  const parsed = photonResponseSchema.safeParse(body);
  if (!parsed.success) throw geocodingUnavailable();

  const results: PlaceSearchResultDto[] = [];
  const seen = new Set<string>();
  for (const feature of parsed.data.features) {
    const result = mapPhotonFeature(feature);
    if (!result) continue;
    const key = `${result.name}|${result.latitude.toFixed(5)}|${result.longitude.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(result);
    if (results.length === PLACE_SEARCH_LIMIT) break;
  }
  return results;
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
