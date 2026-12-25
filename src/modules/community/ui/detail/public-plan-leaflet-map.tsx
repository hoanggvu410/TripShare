"use client";

import { useMemo, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";

import type { PublicPlanSnapshotPlaceV1 } from "@/modules/community/domain/dto";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import {
  MAP_THEME_STYLES,
  mapTileLayerOptions,
  nameMapContainer,
  useMapTheme,
} from "@/shared/ui/map-tiles";

export interface PublicPlanLeafletMapProps {
  places: PublicPlanSnapshotPlaceV1[];
}

/** Read-only map of a public plan's places: numbered markers, fitted bounds, no editing. */
/** Bản đồ Leaflet của plan công khai. */
export default function PublicPlanLeafletMap({ places }: PublicPlanLeafletMapProps) {
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const t = useMessages(detailMessages).map;
  const theme = useMapTheme();
  const tiles = mapTileLayerOptions(theme, useLocale());
  const bounds = useMemo(
    () => L.latLngBounds(places.map((place) => [place.latitude, place.longitude])),
    [places],
  );
  // The icon carries only the stop number, so no HTML is built from a place name.
  const icons = useMemo(
    () =>
      places.map((_, index) =>
        L.divIcon({
          className: "tripshare-map-marker",
          html: `<span><b>${index + 1}</b></span>`,
          iconSize: [36, 42],
          iconAnchor: [18, 40],
        }),
      ),
    [places],
  );

  return (
    <div
      className="tripshare-map relative isolate h-full"
      data-map-theme={theme}
      data-map-tiles={tiles.provider}
    >
      <style>{MAP_THEME_STYLES}</style>
      <MapContainer
        // MapContainer treats unknown props as map options, so name the focusable container here.
        ref={(map) => nameMapContainer(map?.getContainer(), t.label)}
        bounds={bounds}
        boundsOptions={{ padding: [36, 36], maxZoom: 15 }}
        className="h-full w-full"
        scrollWheelZoom={false}
      >
        <TileLayer
          url={tiles.url}
          attribution={tiles.attribution}
          maxZoom={tiles.maxZoom}
          eventHandlers={{
            tileerror: () => setTilesUnavailable(true),
            tileload: () => setTilesUnavailable(false),
          }}
        />
        {places.map((place, index) => {
          const label = `${index + 1}. ${place.name}`;
          return (
            <Marker
              key={place.key}
              position={[place.latitude, place.longitude]}
              icon={icons[index]}
              keyboard
              title={place.name}
              eventHandlers={{
                add: (event) =>
                  (event.target as L.Marker).getElement()?.setAttribute("aria-label", label),
              }}
            >
              <Tooltip direction="top" offset={[0, -34]}>
                {place.name}
              </Tooltip>
            </Marker>
          );
        })}
      </MapContainer>
      {tilesUnavailable ? (
        <p
          role="status"
          className="absolute bottom-8 left-3 z-[450] max-w-[17rem] rounded-control border border-border bg-surface px-3 py-2 text-xs text-foreground shadow-card"
        >
          {t.tilesFailed}
        </p>
      ) : null}
    </div>
  );
}
