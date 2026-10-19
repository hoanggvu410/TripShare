"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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

export type MapTheme = "light" | "dark";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

/** Same rule as the app theme: an explicit `data-theme` wins, otherwise the device preference. */
export function resolveMapTheme(
  dataTheme: string | null | undefined,
  prefersDark: boolean,
): MapTheme {
  if (dataTheme === "dark" || dataTheme === "light") return dataTheme;
  return prefersDark ? "dark" : "light";
}

function prefersDarkScheme() {
  return typeof window.matchMedia === "function" && window.matchMedia(DARK_SCHEME_QUERY).matches;
}

function getMapTheme(): MapTheme {
  return resolveMapTheme(document.documentElement.getAttribute("data-theme"), prefersDarkScheme());
}

function subscribeToMapTheme(callback: () => void) {
  // The theme control sets or removes `data-theme` on <html>; "Match device" follows the media query.
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const media =
    typeof window.matchMedia === "function" ? window.matchMedia(DARK_SCHEME_QUERY) : null;
  media?.addEventListener("change", callback);
  return () => {
    observer.disconnect();
    media?.removeEventListener("change", callback);
  };
}

/**
 * CARTO raster basemaps (no API key). `{r}` asks for `@2x` tiles on high-density screens; CARTO
 * serves zoom levels up to 20.
 */
export function mapTileLayerOptions(theme: MapTheme) {
  return {
    url: `https://{s}.basemaps.cartocdn.com/${theme === "dark" ? "dark_all" : "light_all"}/{z}/{x}/{y}{r}.png`,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: "abcd",
    maxZoom: 20,
  } as const;
}

const darkAttributionRules =
  ".tripshare-plan-map .leaflet-control-attribution { background: var(--surface); color: var(--text); } .tripshare-plan-map .leaflet-control-attribution a { color: #c8dcff; text-decoration: underline; text-underline-offset: 2px; } .tripshare-plan-map .leaflet-control-attribution a:focus-visible { outline: 2px solid #ffad86; outline-offset: 2px; border-radius: 2px; }";

const darkAttributionStyles = `${darkAttributionRules.replaceAll(".tripshare-plan-map", '[data-theme="dark"] .tripshare-plan-map')} @media (prefers-color-scheme: dark) { ${darkAttributionRules.replaceAll(".tripshare-plan-map", ":root:not([data-theme]) .tripshare-plan-map")} }`;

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
export function placeMarkerNumbers(places: PlaceDto[], routePlaceIds: string[]) {
  return new Map(
    places.map((place, index) => {
      if (!routePlaceIds.length) return [place.id, index + 1] as const;
      const routeIndex = routePlaceIds.indexOf(place.id);
      return [place.id, routeIndex >= 0 ? routeIndex + 1 : null] as const;
    }),
  );
}

export function placeMarkerLabel(number: number | null, name: string) {
  return number === null ? name : `${number}. ${name}`;
}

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
  const theme = useSyncExternalStore(subscribeToMapTheme, getMapTheme, () => "light" as const);
  const tiles = mapTileLayerOptions(theme);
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
    <div className="tripshare-plan-map relative isolate h-full">
      <style>{darkAttributionStyles}</style>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={places.length ? 12 : 5}
        className="h-full w-full"
        scrollWheelZoom
        aria-label="Trip places map"
      >
        <TileLayer
          url={tiles.url}
          attribution={tiles.attribution}
          subdomains={tiles.subdomains}
          maxZoom={tiles.maxZoom}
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
