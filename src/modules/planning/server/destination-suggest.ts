// Destination suggestions (plan 36 §4.1, G-D1–G-D3): which geocoder candidates may be offered as
// a trip destination, which ones the user did not mean, and which ones are the same place.
// Pure: the geocoder calls stay in place-search-service.
import { distanceBetweenKm } from "@/modules/planning/server/geocode-common";
import type {
  GeocodeCandidate,
  GeocodeExtent,
} from "@/modules/planning/server/place-search-service";

/**
 * 0: a current settlement or region node (`place=city|town|state|…`); 1: an area that is not a
 * settlement node (administrative boundary, island, archipelago, bay); 2: a former boundary
 * (`boundary=historic`, e.g. a province merged in 2025). Within a group of the same place the
 * lowest rank gives the label and the coordinates.
 */
export type SuggestRank = 0 | 1 | 2;

export interface SuggestClass {
  rank: SuggestRank;
  kind: "region" | "city";
}

export interface SuggestEntry {
  candidate: GeocodeCandidate;
  suggest: SuggestClass | null;
}

const REGION_PLACES = new Set(["country", "state", "province", "region"]);
const CITY_PLACES = new Set(["city", "town", "municipality"]);
// G-D1: islands, archipelagos and bays are trip destinations (Côn Đảo, Phú Quốc, Hạ Long Bay).
const AREA_PLACES = new Set(["county", "island", "archipelago"]);

/** Photon's OSM tags → suggestion class; `null` for villages, city parts, POIs and roads. */
/** Phân loại kết quả Photon thành vùng, thành phố. */
export function classifyPhotonTags(key?: string, value?: string): SuggestClass | null {
  if (key === "place" && value) {
    if (REGION_PLACES.has(value)) return { rank: 0, kind: "region" };
    if (CITY_PLACES.has(value)) return { rank: 0, kind: "city" };
    if (AREA_PLACES.has(value)) return { rank: 1, kind: "region" };
    return null;
  }
  if (key === "natural" && value === "bay") return { rank: 1, kind: "region" };
  if (key === "boundary" && value === "administrative") return { rank: 1, kind: "region" };
  if (key === "boundary" && value === "historic") return { rank: 2, kind: "region" };
  return null;
}

/** LocationIQ autocomplete answers carry only the mapped kind and the OSM type as `category`. */
/** Phân loại kết quả LocationIQ. */
export function classifyLocationIq(candidate: GeocodeCandidate): SuggestClass | null {
  if (candidate.kind === "region" || candidate.kind === "city") {
    return { rank: 0, kind: candidate.kind };
  }
  if (candidate.category && /^(island|archipelago|bay)$/.test(candidate.category)) {
    return { rank: 1, kind: "region" };
  }
  return null;
}

/** Lower case, no diacritics ("Đà Lạt" → "da lat"), punctuation as spaces. */
/** Bỏ dấu và chuẩn hóa chữ để so sánh. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Chuẩn hóa chữ và bỏ khoảng trắng. */
function compact(value: string): string {
  return foldText(value).replace(/ /g, "");
}

/** G-D3: wards and communes ("Phường Sa Pả", "Ha Giang 1 Ward", "Xã Tân An Hội"). */
/** Kiểm tra tên là phường, xã. */
export function isWardName(name: string): boolean {
  const folded = foldText(name);
  return /^(phuong|xa|thi tran) /.test(folded) || /(^| )(ward|commune)( |$)/.test(folded);
}

/** OSM tags Haneda as an island; an airport is never a trip destination. */
/** Kiểm tra tên là sân bay. */
export function isAirportName(name: string): boolean {
  return /(^| )(airport|san bay)( |$)/.test(foldText(name));
}

/** Below this many letters the user is still typing a prefix ("Ha"), so nothing is filtered. */
export const NAME_FILTER_MIN_LENGTH = 3;

/**
 * G-D2: the candidate's name contains what was typed, or the other way round, ignoring case,
 * diacritics and spaces ("Hà Nội" matches "Hanoi"; "Huế" does not match "Hungary").
 */
/** Kiểm tra tên gợi ý khớp chữ đang gõ. */
export function matchesTyped(name: string, typed: string): boolean {
  const wanted = compact(typed);
  if (wanted.length < NAME_FILTER_MIN_LENGTH) return true;
  const offered = compact(name);
  if (offered.includes(wanted) || wanted.includes(offered)) return true;
  // V1 m1: without "City", "Province", "Thành phố", …: "Thành phố Hồ Chí Minh" finds "Ho Chi Minh City".
  const wantedBase = baseName(typed);
  const offeredBase = baseName(name);
  return (
    wantedBase.length >= NAME_FILTER_MIN_LENGTH &&
    offeredBase.length > 0 &&
    (offeredBase.includes(wantedBase) || wantedBase.includes(offeredBase))
  );
}

const AFFIXES =
  /\b(province|city|district|municipality|prefecture|island|islands|bay|former|tinh|thanh pho|thi xa|huyen|dac khu)\b/g;

/** The place's name without "Province", "City", "Island", "(former)", "Tỉnh", …: one key. */
/** Lấy tên gốc của địa danh (bỏ chữ Tỉnh, Thành phố). */
export function baseName(name: string): string {
  return foldText(name.replace(/\([^)]*\)/g, " "))
    .replace(AFFIXES, " ")
    .replace(/ /g, "");
}

/** Two candidates this close (or one inside the other's box) with the same base name are one. */
export const SAME_PLACE_KM = 80;

/** Kiểm tra một điểm nằm trong khung vùng. */
function contains(extent: GeocodeExtent, point: GeocodeCandidate): boolean {
  const inLongitude =
    extent.west <= extent.east
      ? point.longitude >= extent.west && point.longitude <= extent.east
      : point.longitude >= extent.west || point.longitude <= extent.east;
  return inLongitude && point.latitude >= extent.south && point.latitude <= extent.north;
}

/** Kiểm tra hai kết quả là cùng một nơi. */
function samePlace(a: GeocodeCandidate, b: GeocodeCandidate): boolean {
  if (baseName(a.name) !== baseName(b.name)) return false;
  if (a.countryCode && b.countryCode && a.countryCode !== b.countryCode) return false;
  return (
    distanceBetweenKm(a, b) <= SAME_PLACE_KM ||
    (a.extent !== null && contains(a.extent, b)) ||
    (b.extent !== null && contains(b.extent, a))
  );
}

/** Tính diện tích khung vùng. */
function extentArea(extent: GeocodeExtent): number {
  const width =
    extent.west <= extent.east ? extent.east - extent.west : 360 - extent.west + extent.east;
  return width * (extent.north - extent.south);
}

export interface PickedSuggestion {
  candidate: GeocodeCandidate;
  kind: "region" | "city";
  /** The widest extent among the candidates merged into this one. */
  extent: GeocodeExtent | null;
}

/**
 * The destinations to offer, in the geocoder's order (plan 36 §4.1): candidates that are not a
 * settlement or area are dropped; with ≥ 3 letters typed, so are names that do not contain them;
 * wards and communes are kept only when nothing else is left; candidates naming the same place
 * become one, shown with the lowest-rank member's name and coordinates and the widest extent.
 */
/** Chọn các gợi ý điểm đến tốt nhất, bỏ trùng. */
export function pickSuggestions(
  entries: SuggestEntry[],
  typed: string,
  limit: number,
): PickedSuggestion[] {
  const offered = entries.filter(
    (entry): entry is SuggestEntry & { suggest: SuggestClass } =>
      entry.suggest !== null &&
      !isAirportName(entry.candidate.name) &&
      matchesTyped(entry.candidate.name, typed),
  );
  const named = offered.filter((entry) => !isWardName(entry.candidate.name));
  const pool = named.length > 0 ? named : offered;

  const groups: Array<Array<SuggestEntry & { suggest: SuggestClass }>> = [];
  for (const entry of pool) {
    const group = groups.find((members) => samePlace(members[0]!.candidate, entry.candidate));
    if (group) group.push(entry);
    else groups.push([entry]);
  }

  return groups.slice(0, limit).map((members) => {
    let lead = members[0]!;
    for (const member of members) if (member.suggest.rank < lead.suggest.rank) lead = member;
    let extent: GeocodeExtent | null = null;
    for (const member of members) {
      const box = member.candidate.extent;
      if (box && (!extent || extentArea(box) > extentArea(extent))) extent = box;
    }
    return { candidate: lead.candidate, kind: lead.suggest.kind, extent };
  });
}
