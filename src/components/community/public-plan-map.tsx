import { ExternalLink, MapPinned } from "lucide-react";

import type { PublicPlanSnapshotPlaceV1 } from "@/domain/public-plan/dto";

export interface PublicPlanMapProps {
  places: PublicPlanSnapshotPlaceV1[];
}

const MINIMUM_PADDING = 0.02;

function buildEmbedUrl(places: PublicPlanSnapshotPlaceV1[]): string {
  const latitudes = places.map((place) => place.latitude);
  const longitudes = places.map((place) => place.longitude);
  const minimumLatitude = Math.min(...latitudes);
  const maximumLatitude = Math.max(...latitudes);
  const minimumLongitude = Math.min(...longitudes);
  const maximumLongitude = Math.max(...longitudes);
  const latitudePadding = Math.max((maximumLatitude - minimumLatitude) * 0.15, MINIMUM_PADDING);
  const longitudePadding = Math.max((maximumLongitude - minimumLongitude) * 0.15, MINIMUM_PADDING);
  const bounds = [
    minimumLongitude - longitudePadding,
    minimumLatitude - latitudePadding,
    maximumLongitude + longitudePadding,
    maximumLatitude + latitudePadding,
  ].join(",");
  const parameters = new URLSearchParams({
    bbox: bounds,
    layer: "mapnik",
  });

  if (places.length === 1) {
    parameters.set("marker", `${places[0].latitude},${places[0].longitude}`);
  }

  return `https://www.openstreetmap.org/export/embed.html?${parameters.toString()}`;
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
        <p className="mt-3 text-sm font-semibold">No mapped places in this plan</p>
        <p className="mt-1 max-w-xs text-sm leading-6 text-muted-foreground">
          The published itinerary does not include any place coordinates yet.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-xs">
      <iframe
        title="Map of places in this public plan"
        src={buildEmbedUrl(places)}
        className="h-72 w-full border-0 sm:h-80 xl:h-96"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      <div className="border-t border-border p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          OpenStreetMap
        </p>
        <ul className="mt-3 space-y-2" aria-label="Mapped places">
          {places.map((place, index) => (
            <li key={place.key}>
              <a
                href={buildOpenStreetMapUrl(place)}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-10 items-center gap-3 rounded-control px-2 text-sm font-medium outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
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
