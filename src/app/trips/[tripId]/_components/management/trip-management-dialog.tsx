"use client";

import { Settings2 } from "lucide-react";

import {
  TripCoverSettings,
  useTripCover,
} from "@/app/trips/[tripId]/_components/management/trip-cover-settings";
import { PublicationManagement } from "@/modules/community/ui/publication/publication-management";
import { TripOwnerActions } from "@/modules/trips/ui/management/trip-actions";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

interface TripManagementProps {
  tripId: string;
  planMode: "VIEW" | "EDIT";
  tripName: string;
  destination: string;
  description: string | null;
}

/**
 * Mounted only while the dialog is open, so the cover and publication requests run on open.
 * The Trip cover state lives here because both the picker and the republish hint read it.
 */
function TripManagementPanels({
  tripId,
  planMode,
  tripName,
  destination,
  description,
}: TripManagementProps) {
  const cover = useTripCover(tripId);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="grid min-w-0 content-start gap-5">
        <TripCoverSettings
          tripId={tripId}
          destination={destination}
          state={cover.state}
          onRetry={cover.retry}
          onCoverChange={cover.setCoverKey}
        />
        <TripOwnerActions tripId={tripId} planMode={planMode} />
      </div>
      <PublicationManagement
        tripId={tripId}
        tripName={tripName}
        destination={destination}
        description={description}
        tripCoverKey={cover.state.status === "ready" ? cover.state.coverKey : undefined}
      />
    </div>
  );
}

export function TripManagementDialog(props: TripManagementProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {/* Global tokens, not the Overview's --ov-* variables: this trigger sits in the shared
            workspace top bar, and the Overview maps --border/--surface/--ring to its palette. */}
        <Button variant="secondary" className="rounded-full px-4 hover:border-primary">
          <Settings2 size={16} aria-hidden="true" />
          Manage & share
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-5xl overflow-y-auto p-5 sm:p-7"
        // Focus the dialog itself, not the first control, so a stray Enter on open cannot
        // change the plan mode.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Manage trip</DialogTitle>
          <DialogDescription>
            Choose a cover photo, set how your group edits the plan and manage its public version.
          </DialogDescription>
        </DialogHeader>
        <TripManagementPanels {...props} />
      </DialogContent>
    </Dialog>
  );
}
