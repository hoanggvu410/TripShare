"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L, { type LatLngExpression } from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";

import type { PlaceDto } from "@/modules/planning/domain/dto";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import {
  MAP_THEME_STYLES,
  mapTileLayerOptions,
  nameMapContainer,
  useMapTheme,
} from "@/shared/ui/map-tiles";

const DEFAULT_CENTER: LatLngExpression = [16.0544, 108.2022];

/** Tự căn khung bản đồ theo các địa điểm. */
function MapViewport({
  places,
  selectedId,
  routePlaceIds,
}: {
  places: PlaceDto[];
  selectedId?: string;
  routePlaceIds: string[];
}) {
  const map = useMap();
  useEffect(() => {
    const activePlaces = routePlaceIds.length
      ? routePlaceIds
          .map((id) => places.find((place) => place.id === id))
          .filter((place): place is PlaceDto => Boolean(place))
      : places;
    const selected = places.find((place) => place.id === selectedId);
    if (selected) {
      map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 14), {
        duration: 0.35,
      });
      return;
    }
    if (activePlaces.length === 1)
      map.setView([activePlaces[0].latitude, activePlaces[0].longitude], 14);
    if (activePlaces.length > 1) {
      map.fitBounds(
        activePlaces.map((place) => [place.latitude, place.longitude]),
        { padding: [42, 42] },
      );
    }
  }, [map, places, routePlaceIds, selectedId]);
  return null;
}

/** Stop number shown on each marker: route order when a route is shown, otherwise list order. */
/** Đánh số các marker theo thứ tự tuyến đi. */
export function placeMarkerNumbers(places: PlaceDto[], routePlaceIds: string[]) {
  return new Map(
    places.map((place, index) => {
      if (!routePlaceIds.length) return [place.id, index + 1] as const;
      const routeIndex = routePlaceIds.indexOf(place.id);
      return [place.id, routeIndex >= 0 ? routeIndex + 1 : null] as const;
    }),
  );
}

/** Tạo nhãn cho marker. */
export function placeMarkerLabel(number: number | null, name: string) {
  return number === null ? name : `${number}. ${name}`;
}

/** Một marker địa điểm trên bản đồ. */
function PlaceMarker({
  place,
  icon,
  label,
  onSelect,
}: {
  place: PlaceDto;
  icon: L.DivIcon | undefined;
  label: string;
  onSelect: (placeId: string) => void;
}) {
  const markerRef = useRef<L.Marker | null>(null);
  // Leaflet owns the marker element. The accessible name is set as an attribute, so no HTML is
  // built from the place name; it is reapplied when the label or icon changes.
  useEffect(() => {
    markerRef.current?.getElement()?.setAttribute("aria-label", label);
  }, [icon, label]);
  return (
    <Marker
      ref={markerRef}
      position={[place.latitude, place.longitude]}
      icon={icon}
      eventHandlers={{
        add: (event) => (event.target as L.Marker).getElement()?.setAttribute("aria-label", label),
        click: () => onSelect(place.id),
      }}
      keyboard
      title={place.name}
    >
      <Tooltip direction="top" offset={[0, -34]}>
        {place.name}
      </Tooltip>
    </Marker>
  );
}

/** Bắt sự kiện bấm bản đồ để chọn tọa độ. */
function LocationPicker({ onPick }: { onPick?: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: ({ latlng }) => onPick?.(latlng.lat, latlng.lng) });
  return null;
}

export interface PlaceMapProps {
  places: PlaceDto[];
  routePlaceIds?: string[];
  routeColor?: string;
  selectedId?: string;
  onSelect: (placeId: string) => void;
  onLocationSelect?: (latitude: number, longitude: number) => void;
}

/** Bản đồ địa điểm kèm tuyến đi. */
export default function PlaceMap({
  places,
  routePlaceIds = [],
  routeColor = "#0e7c86",
  selectedId,
  onSelect,
  onLocationSelect,
}: PlaceMapProps) {
  const t = useMessages(planningMessages).map;
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const theme = useMapTheme();
  const tiles = mapTileLayerOptions(theme, useLocale());
  const numbers = useMemo(() => placeMarkerNumbers(places, routePlaceIds), [places, routePlaceIds]);
  const icons = useMemo(
    () =>
      new Map(
        places.map((place) => [
          place.id,
          L.divIcon({
            className: "tripshare-map-marker",
            html: `<span class="${place.id === selectedId ? "is-selected" : ""}"><b>${numbers.get(place.id) ?? "•"}</b></span>`,
            iconSize: [36, 42],
            iconAnchor: [18, 40],
          }),
        ]),
      ),
    [numbers, places, selectedId],
  );
  const routePositions = routePlaceIds
    .map((id) => places.find((place) => place.id === id))
    .filter((place): place is PlaceDto => Boolean(place))
    .map((place) => [place.latitude, place.longitude] as [number, number]);

  return (
    <div
      className="tripshare-map tripshare-plan-map relative isolate h-full"
      data-map-theme={theme}
      data-map-tiles={tiles.provider}
    >
      <style>{MAP_THEME_STYLES}</style>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={places.length ? 12 : 5}
        className="h-full w-full"
        scrollWheelZoom
        // MapContainer treats unknown props as map options, so name the DOM container directly.
        ref={(map) => nameMapContainer(map?.getContainer(), t.label)}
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
        <MapViewport places={places} selectedId={selectedId} routePlaceIds={routePlaceIds} />
        {/* Bắt sự kiện bấm bản đồ để chọn vị trí */}
        <LocationPicker onPick={onLocationSelect} />
        {routePositions.length > 1 ? (
          <Polyline
            positions={routePositions}
            pathOptions={{ color: routeColor, weight: 3, dashArray: "5 8", opacity: 0.9 }}
          />
        ) : null}
        {places.map((place) => (
          <PlaceMarker
            key={place.id}
            place={place}
            icon={icons.get(place.id)}
            label={placeMarkerLabel(numbers.get(place.id) ?? null, place.name)}
            onSelect={onSelect}
          />
        ))}
      </MapContainer>
      {tilesUnavailable ? (
        <p
          role="status"
          className="absolute bottom-8 left-3 z-[450] max-w-[17rem] rounded-control border border-border bg-surface px-3 py-2 text-xs text-foreground shadow-card"
        >
          {t.tilesFailed}
        </p>
      ) : null}
      {routePositions.length > 1 ? (
        <p className="pointer-events-none absolute right-3 top-3 z-[450] w-[calc(100%-5.5rem)] max-w-[15rem] rounded-control border border-border bg-surface/95 px-3 py-2 text-xs text-foreground shadow-card">
          {t.linesNote}
        </p>
      ) : null}
    </div>
  );
}
