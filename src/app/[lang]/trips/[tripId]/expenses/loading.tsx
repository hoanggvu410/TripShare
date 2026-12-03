"use client";

import { TripWorkspaceSkeleton } from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-skeleton";
import { expenseMessages } from "@/modules/expenses/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";

// loading.tsx receives no params, so the label comes from the LocaleProvider in [lang]/layout.
/** Giao diện đang tải của tab Chi phí. */
export default function TripExpensesLoading() {
  const t = useMessages(expenseMessages);
  return <TripWorkspaceSkeleton label={t.page.loading} layout="expenses" />;
}
