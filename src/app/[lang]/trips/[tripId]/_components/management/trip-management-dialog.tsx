"use client";

import * as React from "react";
import { Settings2 } from "lucide-react";

import {
  TripCoverSettings,
  useTripCover,
} from "@/app/[lang]/trips/[tripId]/_components/management/trip-cover-settings";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { DuplicateTripSection } from "@/app/[lang]/trips/[tripId]/_components/management/duplicate-trip-section";
import { PublicationManagement } from "@/modules/community/ui/publication/publication-management";
import { DestinationCombobox } from "@/modules/planning/ui/destination-combobox";
import { DeleteTripSection, PlanModeSettings } from "@/modules/trips/ui/management/trip-actions";
import { TripDetailsSettings } from "@/modules/trips/ui/management/trip-details-settings";
import { fetchPhotos } from "@/modules/trips/ui/photos/photos-api";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { cn } from "@/shared/utils";

interface TripManagementProps {
  tripId: string;
  planMode: "VIEW" | "EDIT";
  tripName: string;
  destination: string;
  description: string | null;
  startDate: string;
  endDate: string;
  currency: string;
}

const SECTIONS = [
  { id: "manage-details" },
  { id: "manage-cover" },
  { id: "manage-plan" },
  { id: "manage-share" },
  { id: "manage-copy" },
  { id: "manage-delete" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

/** Marks the section nearest the top of the dialog while the owner scrolls. */
/** Hook xác định mục đang xem khi cuộn hộp thoại quản lý. */
function useActiveSection(): [SectionId, (id: SectionId) => void] {
  const [active, setActive] = React.useState<SectionId>(SECTIONS[0].id);
  React.useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id as SectionId);
      },
      { rootMargin: "0px 0px -55% 0px" },
    );
    for (const section of SECTIONS) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);
  return [active, setActive];
}

/**
 * Mounted only while the dialog is open, so the cover and publication requests run on open.
 * The Trip cover state lives here because both the picker and the republish hint read it.
 * All sections stay visible; the side list only scrolls to them.
 */
/**
 * The ids of the photos the next share makes public (plan 41 L21), for the "photos changed" hint in the share section. A failed
 * request just leaves them unknown, which hides the photo lines.
 */
/** Hook lấy danh sách id ảnh của chuyến đi. */
function useTripPhotoIds(tripId: string): string[] | undefined {
  const [ids, setIds] = React.useState<string[] | undefined>(undefined);
  React.useEffect(() => {
    let cancelled = false;
    fetchPhotos(tripId)
      .then((photos) => {
        if (!cancelled) setIds(photos.filter((photo) => photo.shareable).map((photo) => photo.id));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tripId]);
  return ids;
}

/** Các bảng quản lý chuyến đi (ảnh bìa, xuất bản, chia sẻ). */
function TripManagementPanels({
  tripId,
  planMode,
  tripName,
  destination,
  description,
  startDate,
  endDate,
  currency,
}: TripManagementProps) {
  const cover = useTripCover(tripId);
  const photoIds = useTripPhotoIds(tripId);
  const [active, setActive] = useActiveSection();
  const t = useMessages(tripPagesMessages).manage;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-7">
      {/* Menu các mục quản lý */}
      <nav aria-label={t.nav} className="md:sticky md:top-0 md:self-start">
        <ul className="flex gap-1 overflow-x-auto rounded-card bg-surface-muted p-1.5 md:flex-col">
          {SECTIONS.map((section) => (
            <li key={section.id} className="shrink-0">
              {/* Link nhảy tới một mục */}
              <a
                href={`#${section.id}`}
                aria-current={active === section.id ? "location" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  setActive(section.id);
                  document
                    .getElementById(section.id)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={cn(
                  "block whitespace-nowrap rounded-[0.75rem] px-3.5 py-2.5 text-[0.9375rem] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active === section.id
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-secondary-foreground hover:text-foreground",
                )}
              >
                {t.sections[section.id]}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="grid min-w-0 content-start gap-9">
        {/* Khối sửa thông tin chuyến đi */}
        <TripDetailsSettings
          id="manage-details"
          tripId={tripId}
          trip={{ name: tripName, destination, description, startDate, endDate, currency }}
          destinationInput={<DestinationCombobox />}
        />
        <TripCoverSettings
          id="manage-cover"
          tripId={tripId}
          destination={destination}
          state={cover.state}
          onRetry={cover.retry}
          onCoverChange={cover.setCoverKey}
        />
        <PlanModeSettings id="manage-plan" tripId={tripId} planMode={planMode} />
        <PublicationManagement
          id="manage-share"
          tripId={tripId}
          tripName={tripName}
          destination={destination}
          description={description}
          tripCoverKey={cover.state.status === "ready" ? cover.state.coverKey : undefined}
          tripPhotoIds={photoIds}
        />
        {/* Khối nhân bản chuyến đi */}
        <DuplicateTripSection id="manage-copy" tripId={tripId} tripName={tripName} />
        {/* Khối xóa chuyến đi */}
        <DeleteTripSection id="manage-delete" tripId={tripId} />
      </div>
    </div>
  );
}

/** Hộp thoại Quản lý và chia sẻ chuyến đi. */
export function TripManagementDialog(props: TripManagementProps) {
  const t = useMessages(tripPagesMessages).manage;
  return (
    /* Hộp thoại Quản lý và chia sẻ */
    <Dialog>
      <DialogTrigger asChild>
        {/* Nút Quản lý và chia sẻ */}
        <Button variant="secondary" className="rounded-full px-4">
          <Settings2 size={16} aria-hidden="true" />
          {t.trigger}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-5xl overflow-y-auto p-5 sm:p-8"
        // Focus the dialog itself, not the first control, so a stray Enter on open cannot
        // change the plan mode.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description({ name: props.tripName })}</DialogDescription>
        </DialogHeader>
        <TripManagementPanels {...props} />
      </DialogContent>
    </Dialog>
  );
}
