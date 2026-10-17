"use client";

import { useEffect, useMemo, useState } from "react";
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

const DEFAULT_CENTER: LatLngExpression = [16.0544, 108.2022];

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

export default function PlaceMap({
  places,
  routePlaceIds = [],
  routeColor = "#0e7c86",
  selectedId,
  onSelect,
  onLocationSelect,
}: PlaceMapProps) {
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const icons = useMemo(
    () =>
      new Map(
        places.map((place, index) => [
          place.id,
          L.divIcon({
            className: "tripshare-map-marker",
            html: `<span class="${place.id === selectedId ? "is-selected" : ""}"><b>${routePlaceIds.length ? (routePlaceIds.indexOf(place.id) >= 0 ? routePlaceIds.indexOf(place.id) + 1 : "•") : index + 1}</b></span>`,
            iconSize: [36, 42],
            iconAnchor: [18, 40],
          }),
        ]),
      ),
    [places, routePlaceIds, selectedId],
  );
  const routePositions = routePlaceIds
    .map((id) => places.find((place) => place.id === id))
    .filter((place): place is PlaceDto => Boolean(place))
    .map((place) => [place.latitude, place.longitude] as [number, number]);

  return (
    <div className="tripshare-plan-map relative isolate h-full">
      <style>{`[data-theme="dark"] .tripshare-plan-map .leaflet-tile { filter: grayscale(.72) invert(.9) hue-rotate(165deg) brightness(.83) contrast(.84); } [data-theme="dark"] .tripshare-plan-map .leaflet-control-attribution { background: var(--surface); color: var(--text); } [data-theme="dark"] .tripshare-plan-map .leaflet-control-attribution a { color: #c8dcff; text-decoration: underline; text-underline-offset: 2px; } [data-theme="dark"] .tripshare-plan-map .leaflet-control-attribution a:focus-visible { outline: 2px solid #ffad86; outline-offset: 2px; border-radius: 2px; }`}</style>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={places.length ? 12 : 5}
        className="h-full w-full"
        scrollWheelZoom
        aria-label="Trip places map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTilesUnavailable(true),
            tileload: () => setTilesUnavailable(false),
          }}
        />
        <MapViewport places={places} selectedId={selectedId} routePlaceIds={routePlaceIds} />
        <LocationPicker onPick={onLocationSelect} />
        {routePositions.length > 1 ? (
          <Polyline
            positions={routePositions}
            pathOptions={{ color: routeColor, weight: 3, dashArray: "5 8", opacity: 0.9 }}
          />
        ) : null}
        {places.map((place) => (
          <Marker
            key={place.id}
            position={[place.latitude, place.longitude]}
            icon={icons.get(place.id)}
            eventHandlers={{ click: () => onSelect(place.id) }}
            keyboard
            title={place.name}
          >
            <Tooltip direction="top" offset={[0, -34]}>
              {place.name}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
      {tilesUnavailable ? (
        <p
          role="status"
          className="absolute bottom-8 left-3 z-[450] max-w-[17rem] rounded-control border border-border bg-surface px-3 py-2 text-xs text-foreground shadow-card"
        >
          Map tiles could not load. Saved locations remain available; check your connection.
        </p>
      ) : null}
      {routePositions.length > 1 ? (
        <p className="pointer-events-none absolute right-3 top-3 z-[450] w-[calc(100%-5.5rem)] max-w-[15rem] rounded-control border border-border bg-surface/95 px-3 py-2 text-xs text-foreground shadow-card">
          Connecting lines show stop order, not a travel route.
        </p>
      ) : null}
    </div>
  );
}
