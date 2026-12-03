"use client";

import dynamic from "next/dynamic";

import { planningMessages } from "@/modules/planning/ui/messages";
import type { PlaceMapProps } from "@/modules/planning/ui/place-map";
import { useMessages } from "@/shared/i18n/locale-provider";

/** Khung chờ khi bản đồ đang tải. */
function MapLoading() {
  const t = useMessages(planningMessages).map;
  return (
    <div className="flex min-h-[24rem] items-center justify-center bg-primary-soft text-sm text-muted-foreground">
      {t.loading}
    </div>
  );
}

/** Nạp bản đồ chỉ ở trình duyệt. */
const PlaceMap = dynamic(() => import("@/modules/planning/ui/place-map"), {
  ssr: false,
  loading: () => <MapLoading />,
});

/** Bọc bản đồ để dùng ở trang. */
export function PlaceMapLoader(props: PlaceMapProps) {
  return <PlaceMap {...props} />;
}
