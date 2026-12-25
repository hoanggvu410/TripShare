// Offline route sketch (backlog "offline: map"): a day's stops drawn from their saved coordinates
// without map tiles. Tile servers (OpenStreetMap included) forbid bulk downloads for offline use,
// so the offline copy shows where stops sit relative to each other and links to a maps app, which
// can use its own offline maps.

export interface SketchPoint {
  /** 1-based order of the stop in the day. */
  number: number;
  x: number;
  y: number;
}

export interface RouteSketch {
  width: number;
  height: number;
  points: SketchPoint[];
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Đặt các điểm dừng vào khung `width` × `height` (chừa `padding`), giữ đúng tỷ lệ Bắc–Nam / Đông–Tây
 * (kinh độ co theo cos của vĩ độ trung bình). Một điểm, hoặc mọi điểm trùng nhau, nằm giữa khung.
 * Trả null khi không có điểm nào.
 */
export function routeSketch(
  stops: readonly Coordinates[],
  width = 320,
  height = 200,
  padding = 24,
): RouteSketch | null {
  if (stops.length === 0) return null;
  const meanLatitude = stops.reduce((sum, stop) => sum + stop.latitude, 0) / stops.length;
  const shrink = Math.cos((meanLatitude * Math.PI) / 180);
  const projected = stops.map((stop) => ({ x: stop.longitude * shrink, y: -stop.latitude }));
  const xs = projected.map((point) => point.x);
  const ys = projected.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const innerWidth = width - 2 * padding;
  const innerHeight = height - 2 * padding;
  const scale =
    spanX === 0 && spanY === 0
      ? 0
      : Math.min(
          spanX === 0 ? Infinity : innerWidth / spanX,
          spanY === 0 ? Infinity : innerHeight / spanY,
        );
  // Centre the drawing in the frame on both axes.
  const offsetX = padding + (innerWidth - spanX * scale) / 2;
  const offsetY = padding + (innerHeight - spanY * scale) / 2;
  return {
    width,
    height,
    points: projected.map((point, index) => ({
      number: index + 1,
      x: round(offsetX + (point.x - minX) * scale),
      y: round(offsetY + (point.y - minY) * scale),
    })),
  };
}

/** Làm tròn tọa độ vẽ tới 0,1 px cho SVG gọn. */
function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Liên kết mở một điểm dừng trong ứng dụng bản đồ (Google Maps mở app trên điện thoại, app này
 * dùng được vùng bản đồ đã tải về khi không có mạng).
 */
export function mapsAppLink(stop: Coordinates): string {
  const query = `${stop.latitude.toFixed(6)},${stop.longitude.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
