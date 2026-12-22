/**
 * Plan 41 L3: straight-line distance between stops and a rough travel time, computed in the
 * browser (no routing service). Roads wind, so the straight line is stretched by ROAD_FACTOR.
 */

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6371;
const ROAD_FACTOR = 1.3;
/** Up to this straight-line distance a stop is "walkable". */
export const WALK_LIMIT_KM = 1.2;
const WALK_KMH = 4.5;
const RIDE_KMH = 30;

/** Khoảng cách đường chim bay giữa hai tọa độ (km). */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface TravelEstimate {
  /** Estimated road distance, km with one decimal. */
  km: number;
  minutes: number;
  mode: "walk" | "ride";
}

/** Ước lượng quãng đường và thời gian đi từ a tới b (đi bộ nếu gần, xe máy/ô tô nếu xa). */
export function estimateTravel(a: GeoPoint, b: GeoPoint): TravelEstimate {
  const straight = haversineKm(a, b);
  const road = straight * ROAD_FACTOR;
  const mode = straight <= WALK_LIMIT_KM ? "walk" : "ride";
  const minutes = Math.max(1, Math.round((road / (mode === "walk" ? WALK_KMH : RIDE_KMH)) * 60));
  return { km: Math.round(road * 10) / 10, minutes, mode };
}

/** Tổng quãng đường ước tính khi đi lần lượt qua các điểm (km, một chữ số thập phân). */
export function routeKm(points: GeoPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index++) {
    total += haversineKm(points[index - 1], points[index]) * ROAD_FACTOR;
  }
  return Math.round(total * 10) / 10;
}

/**
 * Thứ tự "gần nhất trước": giữ điểm đầu, mỗi bước đi tới điểm chưa ghé gần nhất.
 * Trả về chỉ số theo thứ tự mới.
 */
export function nearestNeighbourOrder(points: GeoPoint[]): number[] {
  if (points.length <= 2) return points.map((_, index) => index);
  const order = [0];
  const left = new Set(points.map((_, index) => index).slice(1));
  while (left.size) {
    const from = points[order[order.length - 1]];
    let best = -1;
    let bestKm = Infinity;
    for (const index of left) {
      const km = haversineKm(from, points[index]);
      if (km < bestKm) {
        bestKm = km;
        best = index;
      }
    }
    order.push(best);
    left.delete(best);
  }
  return order;
}

/** Kiểm tra thứ tự mới có ngắn hơn rõ rệt (ít nhất 0,1 km) so với thứ tự hiện tại không. */
export function orderSavesDistance(points: GeoPoint[], order: number[]): boolean {
  return routeKm(points) - routeKm(order.map((index) => points[index])) >= 0.1;
}
