import type { OfflineStop } from "@/modules/planning/domain/offline-itinerary";
import { routeSketch } from "@/modules/planning/domain/route-sketch";

export interface OfflineDaySketchProps {
  stops: readonly OfflineStop[];
  /** Accessible description, e.g. "Sketch of day 2: 4 stops in order, north at the top." */
  label: string;
}

/**
 * Sơ đồ một ngày trong bản offline: các điểm dừng đánh số theo thứ tự, nối bằng nét đứt, vẽ từ tọa
 * độ đã lưu (không có ô bản đồ nên xem được khi mất mạng).
 */
export function OfflineDaySketch({ stops, label }: OfflineDaySketchProps) {
  const sketch = routeSketch(stops);
  if (!sketch) return null;
  const path = sketch.points.map((point) => `${point.x},${point.y}`).join(" ");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${sketch.width} ${sketch.height}`}
      className="h-auto w-full max-w-md rounded-control border border-border bg-surface-muted text-primary"
    >
      {sketch.points.length > 1 ? (
        <polyline
          points={path}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeDasharray="6 5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {sketch.points.map((point) => (
        <g key={point.number}>
          <circle cx={point.x} cy={point.y} r={11} fill="currentColor" />
          <text
            x={point.x}
            y={point.y}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-primary-foreground text-[11px] font-bold"
          >
            {point.number}
          </text>
        </g>
      ))}
    </svg>
  );
}
