"use client";

import dynamic from "next/dynamic";

import { planningMessages } from "@/modules/planning/ui/messages";
import type { PlaceMapProps } from "@/modules/planning/ui/place-map";
import { useMessages } from "@/shared/i18n/locale-provider";

function MapLoading() {
  const t = useMessages(planningMessages).map;
  return (
    <div className="flex min-h-[24rem] items-center justify-center bg-primary-soft text-sm text-muted-foreground">
      {t.loading}
    </div>
  );
}

const PlaceMap = dynamic(() => import("@/modules/planning/ui/place-map"), {
  ssr: false,
  loading: () => <MapLoading />,
});

export function PlaceMapLoader(props: PlaceMapProps) {
  return <PlaceMap {...props} />;
}
