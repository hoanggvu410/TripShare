"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { TripManagementDialog } from "@/app/[lang]/trips/[tripId]/_components/management/trip-management-dialog";
import type { TripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils";

export type TripWorkspaceTab = "overview" | "plan" | "expenses" | "members";

export interface TripWorkspaceTrip {
  name: string;
  destination: string;
  description: string | null;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "VIEW" | "EDIT";
  currentUserRole: "OWNER" | "MEMBER";
}

/**
 * Top row shared by every trip workspace tab (UI-01 D7): Back (to My Trips) on the left, the
 * viewer's role badge and, for owners, Manage & share on the right. A client component so the
 * text follows the locale on every tab page without each page passing it (plan 39).
 */
/** Thanh trên cùng của các tab chuyến đi (nút quay lại, tên chuyến). */
export function TripWorkspaceTopBar({
  tripId,
  trip,
  className,
}: {
  tripId: string;
  trip: TripWorkspaceTrip;
  className?: string;
}) {
  const t = useMessages(tripPagesMessages).workspace;
  const isOwner = trip.currentUserRole === "OWNER";
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      {/* Link quay lại danh sách chuyến đi */}
      <Link
        href="/trips"
        className="inline-flex min-h-11 items-center gap-1 rounded-control text-sm font-medium text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {t.back}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="primary">{isOwner ? t.owner : t.member}</Badge>
        {isOwner ? (
          /* Nút Quản lý và chia sẻ */
          <TripManagementDialog
            tripId={tripId}
            planMode={trip.planMode}
            tripName={trip.name}
            destination={trip.destination}
            description={trip.description}
            startDate={trip.startDate}
            endDate={trip.endDate}
            currency={trip.currency}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Tab row with the same counts on every tab (UI-01 D6). */
/** Thanh tab Kế hoạch, Chi phí, Thành viên kèm số lượng. */
export function TripWorkspaceTabs({
  tripId,
  counts,
  active,
  className,
}: {
  tripId: string;
  counts: TripWorkspaceCounts;
  active: TripWorkspaceTab;
  className?: string;
}) {
  const locale = useLocale();
  return (
    /* Thanh tab Kế hoạch, Chi phí, Thành viên */
    <TripTabs
      items={createCoreTripNavigation({
        routeBase: `/trips/${tripId}`,
        planCount: counts.placeCount,
        expenseCount: counts.expenseCount,
        memberCount: counts.memberCount,
        locale,
      })}
      activeValue={active}
      className={className}
    />
  );
}
