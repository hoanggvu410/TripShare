// Text and kind helpers shared by the Photon mapper (place-search-service) and the LocationIQ
// mapper (locationiq-client). Kept apart so the two files do not import each other at runtime.

// Limits match createPlaceSchema so a selected result can be saved unchanged.
export const NAME_MAX_LENGTH = 160;
export const ADDRESS_MAX_LENGTH = 500;
export const CATEGORY_MAX_LENGTH = 80;

/** Cuts to at most `max` UTF-16 units without leaving a lone high surrogate. */
/** Cắt chuỗi theo độ dài tối đa. */
export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  let cut = value.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

/** Tên viết hoàn toàn bằng chữ không phải La-tinh (浅草寺, วัดพระแก้ว): người dùng khó đọc. */
export function isNonLatinName(name: string): boolean {
  return /\p{L}/u.test(name) && !/\p{Script=Latin}/u.test(name);
}

/** So sánh chữ không phân biệt hoa thường. */
export function sameText(left: string, right: string): boolean {
  return left.toLocaleLowerCase() === right.toLocaleLowerCase();
}

/** Joins the non-empty parts that differ from `name` and from each other; null when none. */
/** Ghép địa chỉ, bỏ phần trùng. */
export function joinAddress(parts: ReadonlyArray<string | undefined>, name: string): string | null {
  const kept: string[] = [];
  for (const part of parts) {
    if (!part || sameText(part, name) || kept.some((existing) => sameText(existing, part)))
      continue;
    kept.push(part);
  }
  return kept.length > 0 ? truncate(kept.join(", "), ADDRESS_MAX_LENGTH) : null;
}

/** Kiểm tra tọa độ hợp lệ. */
export function isValidCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/** Great-circle distance in km (haversine). */
/** Tính khoảng cách hai tọa độ theo km. */
export function distanceBetweenKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  /** Đổi độ sang radian. */
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** OSM `place=*` values, shared by both geocoders' kind mapping. */
export const REGION_PLACE_VALUES = new Set(["state", "province", "region", "county", "country"]);
export const CITY_PLACE_VALUES = new Set(["city", "town", "municipality"]);
export const LOCALITY_PLACE_VALUES = new Set([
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
