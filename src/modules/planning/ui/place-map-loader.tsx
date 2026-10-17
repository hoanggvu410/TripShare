"use client";

import dynamic from "next/dynamic";

import type { PlaceMapProps } from "@/modules/planning/ui/place-map";

const PlaceMap = dynamic(() => import("@/modules/planning/ui/place-map"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[24rem] items-center justify-center bg-primary-soft text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

export function PlaceMapLoader(props: PlaceMapProps) {
  return <PlaceMap {...props} />;
}
