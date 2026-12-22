"use client";

import { ArrowDownUp, Bike, Footprints } from "lucide-react";

import type { PlanDay } from "@/modules/collaboration/domain/yjs-document";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import {
  estimateTravel,
  nearestNeighbourOrder,
  orderSavesDistance,
  routeKm,
} from "@/modules/planning/domain/travel";
import { planningMessages } from "@/modules/planning/ui/messages";
import { Button } from "@/shared/ui/button";
import { formatNumber } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";

/** Plan 41 L3: một dòng nhỏ giữa hai điểm dừng: quãng đường và thời gian ước tính. */
export function TravelLeg({ from, to }: { from?: PlaceDto; to?: PlaceDto }) {
  const locale = useLocale();
  const t = planningMessages[locale].board;
  if (!from || !to) return null;
  const leg = estimateTravel(from, to);
  const km = formatNumber(locale, leg.km);
  const Icon = leg.mode === "walk" ? Footprints : Bike;
  return (
    <p className="mb-2 flex items-center gap-1.5 text-xs text-board-muted">
      <Icon aria-hidden="true" className="size-3.5" />
      {leg.mode === "walk" ? t.walkTo(km, leg.minutes) : t.rideTo(km, leg.minutes)}
    </p>
  );
}

/** Plan 41 L3: tổng quãng đường của ngày và nút sắp xếp theo điểm gần nhất. */
export function DayRouteSummary({
  day,
  placeById,
  canWrite,
  countText,
  onSort,
}: {
  day: PlanDay;
  placeById: Map<string, PlaceDto>;
  canWrite: boolean;
  countText: string;
  onSort: (itemIds: string[]) => void;
}) {
  const locale = useLocale();
  const t = planningMessages[locale].board;
  const stops = day.items
    .map((item) => ({ item, place: placeById.get(item.placeId) }))
    .filter((stop): stop is { item: PlanDay["items"][number]; place: PlaceDto } =>
      Boolean(stop.place),
    );
  const points = stops.map((stop) => stop.place);
  const km = points.length >= 2 ? routeKm(points) : 0;
  const order = nearestNeighbourOrder(points);
  const canSort =
    canWrite &&
    stops.length >= 3 &&
    stops.length === day.items.length &&
    day.items.every((item) => !item.startTime) &&
    orderSavesDistance(points, order);

  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <span className="text-sm text-board-muted">{countText}</span>
      {km > 0 ? (
        <span className="text-xs text-board-muted">{t.dayDistance(formatNumber(locale, km))}</span>
      ) : null}
      {canSort ? (
        /* Nút sắp xếp điểm dừng theo quãng đường */
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-board-foreground"
          title={t.sortHint}
          onClick={() => onSort(order.map((index) => stops[index].item.id))}
        >
          <ArrowDownUp aria-hidden="true" /> {t.sortByDistance}
        </Button>
      ) : null}
    </div>
  );
}
