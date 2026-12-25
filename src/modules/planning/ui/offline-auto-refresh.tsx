"use client";

import * as React from "react";

import { refreshOfflineCopy } from "@/modules/planning/ui/offline-sync";

/**
 * Không hiển thị gì: khi mở một chuyến đi đã lưu offline lúc có mạng, làm mới bản lưu đó trong nền
 * (và xóa nó nếu không còn quyền xem chuyến đi).
 */
export function OfflineAutoRefresh({ tripId }: { tripId: string }) {
  React.useEffect(() => {
    void refreshOfflineCopy(tripId);
  }, [tripId]);
  return null;
}
