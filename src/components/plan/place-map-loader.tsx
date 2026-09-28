"use client";

import dynamic from "next/dynamic";

import type { PlaceMapProps } from "@/components/plan/place-map";

const PlaceMap = dynamic(() => import("@/components/plan/place-map"), {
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
