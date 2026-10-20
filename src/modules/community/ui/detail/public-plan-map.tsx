"use client";

import dynamic from "next/dynamic";
import { ExternalLink, MapPinned } from "lucide-react";

import type { PublicPlanSnapshotPlaceV1 } from "@/modules/community/domain/dto";

const MAP_HEIGHT = "h-72 sm:h-80 xl:h-96";

// Leaflet needs the browser; the placeholder keeps the same height so nothing shifts.
const PublicPlanLeafletMap = dynamic(
  () => import("@/modules/community/ui/detail/public-plan-leaflet-map"),
  {
    ssr: false,
    loading: () => (
      <div
        className={`flex ${MAP_HEIGHT} items-center justify-center bg-primary-soft text-sm text-muted-foreground`}
      >
        Loading map…
      </div>
    ),
  },
);

export interface PublicPlanMapProps {
  places: PublicPlanSnapshotPlaceV1[];
}

function buildOpenStreetMapUrl(place: PublicPlanSnapshotPlaceV1): string {
  const parameters = new URLSearchParams({
    mlat: String(place.latitude),
    mlon: String(place.longitude),
    zoom: "15",
  });
  return `https://www.openstreetmap.org/?${parameters.toString()}`;
}

export function PublicPlanMap({ places }: PublicPlanMapProps) {
  if (places.length === 0) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface-muted p-6 text-center">
        <MapPinned aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="mt-3 text-sm font-semibold">No places to show on the map</p>
        <p className="mt-1 max-w-xs text-sm leading-6 text-muted-foreground">
          No place coordinates were shared in this itinerary.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-xs">
      <div className={MAP_HEIGHT}>
        <PublicPlanLeafletMap places={places} />
      </div>
      <div className="border-t border-border p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          OpenStreetMap
        </p>
        <ul className="mt-3 space-y-2" aria-label="Places on the map">
          {places.map((place, index) => (
            <li key={place.key}>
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
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
