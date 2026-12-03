"use client";

import dynamic from "next/dynamic";
import { ExternalLink, MapPinned } from "lucide-react";

import type { PublicPlanSnapshotPlaceV1 } from "@/modules/community/domain/dto";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useMessages } from "@/shared/i18n/locale-provider";

const MAP_HEIGHT = "h-72 sm:h-80 xl:h-96";

// Leaflet needs the browser; the placeholder keeps the same height so nothing shifts.
/** Nạp bản đồ chỉ ở trình duyệt (không render ở server). */
const PublicPlanLeafletMap = dynamic(
  () => import("@/modules/community/ui/detail/public-plan-leaflet-map"),
  {
    ssr: false,
    loading: () => <MapLoading />,
  },
);

/** Khung chờ khi bản đồ đang tải. */
function MapLoading() {
  const t = useMessages(detailMessages).map;
  return (
    <div
      className={`flex ${MAP_HEIGHT} items-center justify-center bg-primary-soft text-sm text-muted-foreground`}
    >
      {t.loading}
    </div>
  );
}

export interface PublicPlanMapProps {
  places: PublicPlanSnapshotPlaceV1[];
}

/** Tạo link OpenStreetMap cho một địa điểm. */
function buildOpenStreetMapUrl(place: PublicPlanSnapshotPlaceV1): string {
  const parameters = new URLSearchParams({
    mlat: String(place.latitude),
    mlon: String(place.longitude),
    zoom: "15",
  });
  return `https://www.openstreetmap.org/?${parameters.toString()}`;
}

/** Phần bản đồ và danh sách địa điểm của plan. */
export function PublicPlanMap({ places }: PublicPlanMapProps) {
  const t = useMessages(detailMessages).map;
  if (places.length === 0) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface-muted p-6 text-center">
        <MapPinned aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="mt-3 text-sm font-semibold">{t.empty}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-xs">
      <div className={MAP_HEIGHT}>
        {/* Bản đồ Leaflet */}
        <PublicPlanLeafletMap places={places} />
      </div>
      <div className="border-t border-border p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          OpenStreetMap
        </p>
        <ul className="mt-3 space-y-2" aria-label={t.places}>
          {places.map((place, index) => (
            <li key={place.key}>
              {/* Link mở địa điểm trên OpenStreetMap */}
              <a
                href={buildOpenStreetMapUrl(place)}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-10 items-center gap-3 rounded-control px-2 text-sm font-medium outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-fill text-xs font-bold text-primary-foreground">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">{place.name}</span>
                <ExternalLink aria-hidden="true" className="size-3.5 text-muted-foreground" />
                <span className="sr-only">{t.newTab}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
