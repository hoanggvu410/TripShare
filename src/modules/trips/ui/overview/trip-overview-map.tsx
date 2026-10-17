"use client";

import { useState } from "react";

import { PlaceMapLoader } from "@/components/plan/place-map-loader";
import type { PlaceDto } from "@/domain/plan/dto";

export function TripOverviewMap({
  places,
  routePlaceIds,
}: {
  places: PlaceDto[];
  routePlaceIds: string[];
}) {
  const [selectedId, setSelectedId] = useState<string>();
  return (
    <PlaceMapLoader
      places={places}
      routePlaceIds={routePlaceIds}
      routeColor="#204ecf"
      selectedId={selectedId}
      onSelect={setSelectedId}
    />
  );
}
