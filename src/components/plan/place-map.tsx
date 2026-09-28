"use client";

import { useEffect, useMemo } from "react";
import L, { type LatLngExpression } from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";

import type { PlaceDto } from "@/domain/plan/dto";

const DEFAULT_CENTER: LatLngExpression = [16.0544, 108.2022];

function MapViewport({ places, selectedId }: { places: PlaceDto[]; selectedId?: string }) {
  const map = useMap();
  useEffect(() => {
    const selected = places.find((place) => place.id === selectedId);
    if (selected) {
      map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 14), {
        duration: 0.35,
      });
      return;
    }
    if (places.length === 1) map.setView([places[0].latitude, places[0].longitude], 14);
    if (places.length > 1) {
      map.fitBounds(
        places.map((place) => [place.latitude, place.longitude]),
        { padding: [42, 42] },
      );
    }
  }, [map, places, selectedId]);
  return null;
}

function LocationPicker({ onPick }: { onPick?: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: ({ latlng }) => onPick?.(latlng.lat, latlng.lng) });
  return null;
}

export interface PlaceMapProps {
  places: PlaceDto[];
  selectedId?: string;
  onSelect: (placeId: string) => void;
  onLocationSelect?: (latitude: number, longitude: number) => void;
}

export default function PlaceMap({
  places,
  selectedId,
  onSelect,
  onLocationSelect,
}: PlaceMapProps) {
  const icons = useMemo(
    () =>
      new Map(
        places.map((place, index) => [
          place.id,
          L.divIcon({
            className: "tripshare-map-marker",
            html: `<span class="${place.id === selectedId ? "is-selected" : ""}"><b>${index + 1}</b></span>`,
            iconSize: [36, 42],
            iconAnchor: [18, 40],
          }),
        ]),
      ),
    [places, selectedId],
  );

  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={places.length ? 12 : 5}
      className="h-full min-h-[24rem] w-full"
      scrollWheelZoom
      aria-label="Trip places map"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapViewport places={places} selectedId={selectedId} />
      <LocationPicker onPick={onLocationSelect} />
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
  );
}
