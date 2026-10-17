"use client";

import { useState } from "react";

import { PlaceMapLoader } from "@/modules/planning/ui/place-map-loader";
import type { PlaceDto } from "@/modules/planning/domain/dto";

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
