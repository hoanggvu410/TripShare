import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { TripManagementDialog } from "@/app/[lang]/trips/[tripId]/_components/management/trip-management-dialog";
import type { TripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils";

export type TripWorkspaceTab = "overview" | "plan" | "expenses" | "members";

export interface TripWorkspaceTrip {
  name: string;
  destination: string;
  description: string | null;
  planMode: "VIEW" | "EDIT";
  currentUserRole: "OWNER" | "MEMBER";
}

/**
 * Top row shared by every trip workspace tab (UI-01 D7): Back (to My Trips) on the left, the
 * viewer's role badge and, for owners, Manage & share on the right.
 */
export function TripWorkspaceTopBar({
  tripId,
  trip,
  className,
}: {
  tripId: string;
  trip: TripWorkspaceTrip;
  className?: string;
}) {
  const isOwner = trip.currentUserRole === "OWNER";
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <Link
        href="/trips"
        className="inline-flex min-h-11 items-center gap-1 rounded-control text-sm font-medium text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        Back
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="primary">{isOwner ? "Trip owner" : "Member"}</Badge>
        {isOwner ? (
          <TripManagementDialog
            tripId={tripId}
            planMode={trip.planMode}
            tripName={trip.name}
            destination={trip.destination}
            description={trip.description}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Tab row with the same counts on every tab (UI-01 D6). */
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
  return (
    <TripTabs
      items={createCoreTripNavigation({
        routeBase: `/trips/${tripId}`,
        planCount: counts.placeCount,
        expenseCount: counts.expenseCount,
        memberCount: counts.memberCount,
      })}
      activeValue={active}
      className={className}
    />
  );
}
