"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, Plus } from "lucide-react";

import { TRIP_PHOTO_MAX_COUNT, type TripPhotoDto } from "@/modules/trips/domain/photos";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { TripPhotosDialog } from "@/modules/trips/ui/photos/trip-photos-dialog";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { PhotoStack } from "@/shared/ui/photo-stack";

export interface TripPhotosPanelProps {
  tripId: string;
  tripName: string;
  destination: string;
  initialPhotos: TripPhotoDto[];
  /** OWNER: manages every photo. Members add photos and manage their own (plan 41 L21). */
  isOwner: boolean;
  /** A photo store is configured; without one nothing can be added. */
  uploadsEnabled: boolean;
}

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";

/**
 * The Trip's photos on the Overview (plan 33 §4.5): a flip-through stack with a button to add or
 * manage photos. Nothing is shown when there are no photos and none can be added.
 */
/** Khung ảnh của chuyến đi trên trang tổng quan, có nút quản lý ảnh. */
export function TripPhotosPanel({
  tripId,
  tripName,
  destination,
  initialPhotos,
  isOwner,
  uploadsEnabled,
}: TripPhotosPanelProps) {
  const router = useRouter();
  const t = useMessages(tripPagesMessages).photosPanel;
  const [photos, setPhotosState] = React.useState(initialPhotos);
  // The ticket thumbnail above is rendered on the server from the first photo: when the dialog
  // closes after a change, ask the page to render again so it shows the new cover.
  const changed = React.useRef(false);
  /** Cập nhật danh sách ảnh và đánh dấu là đã thay đổi. */
  const setPhotos = React.useCallback<React.Dispatch<React.SetStateAction<TripPhotoDto[]>>>(
    (update) => {
      changed.current = true;
      setPhotosState(update);
    },
    [],
  );
  const [open, setOpen] = React.useState(false);
  const [pickOnOpen, setPickOnOpen] = React.useState(false);
  const headingId = React.useId();

  const canManage = isOwner || uploadsEnabled || photos.some((photo) => photo.mine);
  const dialog = canManage ? (
    /* Hộp thoại quản lý ảnh */
    <TripPhotosDialog
      tripId={tripId}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setPickOnOpen(false);
          if (changed.current) {
            changed.current = false;
            router.refresh();
          }
        }
      }}
      photos={photos}
      setPhotos={setPhotos}
      isOwner={isOwner}
      uploadsEnabled={uploadsEnabled}
      pickOnOpen={pickOnOpen}
    />
  ) : null;

  if (photos.length === 0) {
    // Nothing to show: an invitation when photos can be added.
    if (!uploadsEnabled) return dialog;
    return (
      <>
        {/* Khung khi chưa có ảnh */}
        <article
          className="flex flex-col items-center gap-3 rounded-card-lg border-2 border-dashed border-border p-6 text-center sm:flex-row sm:text-left"
          aria-labelledby={headingId}
        >
          <ImageIcon aria-hidden="true" className="size-8 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="font-display text-xl font-extrabold tracking-tight">
              {t.emptyTitle}
            </h2>
            <p className="mt-1 text-sm text-secondary-foreground">
              {isOwner ? t.emptyBody : t.emptyBodyMember}
            </p>
          </div>
          {/* Nút Thêm ảnh */}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setPickOnOpen(true);
              setOpen(true);
            }}
          >
            <Plus aria-hidden="true" />
            {t.addPhotos}
          </Button>
        </article>
        {dialog}
      </>
    );
  }

  return (
    <>
      {/* Khung chồng ảnh */}
      <article className={panel} aria-labelledby={headingId}>
        <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-8">
          {/* Chồng ảnh lật xem */}
          <PhotoStack
            photos={photos}
            label={t.stackLabel({ name: tripName })}
            destination={destination}
            size="compact"
            className="px-1 pb-2"
          />
          <div className="min-w-0">
            <div className="flex items-baseline gap-3">
              <h2
                id={headingId}
                className="font-display text-2xl font-extrabold tracking-[-0.02em] sm:text-[1.625rem]"
              >
                {t.heading}
              </h2>
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                {photos.length} / {TRIP_PHOTO_MAX_COUNT}
              </span>
            </div>
            <p className="mt-1 text-sm text-secondary-foreground">
              {photos.length > 1 ? t.flipHint : t.single}
            </p>
            {canManage ? (
              /* Nút Quản lý ảnh */
              <Button
                type="button"
                variant="secondary"
                className="mt-4"
                onClick={() => {
                  setPickOnOpen(false);
                  setOpen(true);
                }}
              >
                <ImageIcon aria-hidden="true" />
                {isOwner || !uploadsEnabled ? t.manage : t.addOrManage}
              </Button>
            ) : null}
          </div>
        </div>
      </article>
      {dialog}
    </>
  );
}
