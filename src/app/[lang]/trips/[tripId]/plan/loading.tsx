"use client";

import { TripWorkspaceSkeleton } from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-skeleton";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";

// loading.tsx receives no params, so the label comes from the LocaleProvider in [lang]/layout.
/** Giao diện đang tải của tab Kế hoạch. */
export default function TripPlanLoading() {
  const t = useMessages(planningMessages);
  return <TripWorkspaceSkeleton label={t.page.loading} layout="plan" />;
}
