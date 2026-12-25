"use client";

import * as React from "react";
import Image from "next/image";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";

import {
  TRIP_PHOTO_CAPTION_MAX,
  TRIP_PHOTO_MAX_COUNT,
  type TripPhotoDto,
} from "@/modules/trips/domain/photos";
import {
  deletePhoto,
  describePhotoError,
  reorderPhotos,
  updatePhotoCaption,
  updatePhotoSharing,
  uploadPhoto,
  PhotosApiError,
} from "@/modules/trips/ui/photos/photos-api";
import { tripsMessages } from "@/modules/trips/ui/messages";
import { PreparePhotoError, preparePhoto } from "@/modules/trips/ui/photos/prepare-photo";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

export interface TripPhotosDialogProps {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photos: TripPhotoDto[];
  setPhotos: React.Dispatch<React.SetStateAction<TripPhotoDto[]>>;
  /** OWNER: manages every photo and the order. Members manage the photos they added. */
  isOwner: boolean;
  /** A photo store is configured: without it only reordering and deleting are offered. */
  uploadsEnabled: boolean;
  /** Open the file picker as soon as the dialog opens (the empty panel's "Add photos"). */
  pickOnOpen?: boolean;
}

interface UploadRow {
  id: number;
  name: string;
  status: "preparing" | "uploading" | "added" | "failed";
  message?: string;
}

/** Đánh lại vị trí các ảnh. */
const renumber = (photos: TripPhotoDto[]) =>
  photos.map((photo, position) => ({ ...photo, position }));

/**
 * The trip's photo manager (plan 33 §4.5, plan 41 L21): add, share on Explore or not, caption,
 * delete; the owner also chooses the first photo.
 */
/** Hộp thoại quản lý ảnh chuyến đi. */
export function TripPhotosDialog({
  tripId,
  open,
  onOpenChange,
  photos,
  setPhotos,
  isOwner,
  uploadsEnabled,
  pickOnOpen = false,
}: TripPhotosDialogProps) {
  const locale = useLocale();
  const t = tripsMessages[locale].photos;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const photosRef = React.useRef(photos);
  const nextRow = React.useRef(0);
  const [uploads, setUploads] = React.useState<UploadRow[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  const [workingId, setWorkingId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);

  React.useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const full = photos.length >= TRIP_PHOTO_MAX_COUNT;
  const busy = adding || workingId !== null;

  /** Cập nhật một dòng đang tải lên. */
  const patchRow = (id: number, patch: Partial<UploadRow>) =>
    setUploads((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  /** Thêm các file được chọn và tải lên. */
  async function addFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (files.length === 0 || adding) return;
    setAdding(true);
    setError(null);
    setUploads([]);
    let count = photosRef.current.length;
    try {
      for (const file of files) {
        const id = (nextRow.current += 1);
        if (count >= TRIP_PHOTO_MAX_COUNT) {
          setUploads((rows) => [
            ...rows,
            {
              id,
              name: file.name,
              status: "failed",
              message: t.limitReached(TRIP_PHOTO_MAX_COUNT),
            },
          ]);
          continue;
        }
        setUploads((rows) => [...rows, { id, name: file.name, status: "preparing" }]);
        try {
          const prepared = await preparePhoto(file);
          patchRow(id, { status: "uploading" });
          const created = await uploadPhoto(tripId, prepared);
          setPhotos((current) => renumber([...current, created]));
          count += 1;
          patchRow(id, { status: "added" });
        } catch (cause) {
          patchRow(id, {
            status: "failed",
            message:
              cause instanceof PreparePhotoError
                ? t.prepare[cause.code]
                : describePhotoError(cause, undefined, locale),
          });
          // A rate limit or a lost store will fail the rest of the batch the same way.
          if (cause instanceof PhotosApiError && [429, 503].includes(cause.status)) break;
        }
      }
    } finally {
      setAdding(false);
    }
  }

  /** Đưa một ảnh lên đầu. */
  async function makeFirst(photo: TripPhotoDto) {
    if (busy) return;
    const previous = photos;
    const next = renumber([photo, ...photos.filter((item) => item.id !== photo.id)]);
    setWorkingId(photo.id);
    setError(null);
    setPhotos(next);
    try {
      setPhotos(
        await reorderPhotos(
          tripId,
          next.map((item) => item.id),
        ),
      );
    } catch (cause) {
      setPhotos(previous);
      setError(describePhotoError(cause, t.reorderFailed, locale));
    } finally {
      setWorkingId(null);
    }
  }

  /** Lưu chú thích ảnh. */
  async function saveCaption(photo: TripPhotoDto) {
    if (busy) return;
    setWorkingId(photo.id);
    setError(null);
    try {
      const saved = await updatePhotoCaption(tripId, photo.id, draft.trim() || null);
      setPhotos((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setEditingId(null);
    } catch (cause) {
      setError(describePhotoError(cause, t.captionFailed, locale));
    } finally {
      setWorkingId(null);
    }
  }

  /** Bật hoặc tắt chia sẻ một ảnh lên Khám phá. */
  async function toggleSharing(photo: TripPhotoDto) {
    if (busy) return;
    setWorkingId(photo.id);
    setError(null);
    try {
      const saved = await updatePhotoSharing(tripId, photo.id, !photo.shareable);
      setPhotos((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    } catch (cause) {
      setError(describePhotoError(cause, t.shareFailed, locale));
    } finally {
      setWorkingId(null);
    }
  }

  /** Xóa một ảnh. */
  async function remove(photo: TripPhotoDto) {
    if (busy) return;
    setWorkingId(photo.id);
    setError(null);
    try {
      await deletePhoto(tripId, photo.id);
      setPhotos((current) => renumber(current.filter((item) => item.id !== photo.id)));
      setConfirmingId(null);
    } catch (cause) {
      setError(describePhotoError(cause, t.deleteFailed, locale));
    } finally {
      setWorkingId(null);
    }
  }

  return (
    /* Hộp thoại quản lý ảnh */
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto overscroll-contain"
        onOpenAutoFocus={(event) => {
          if (!pickOnOpen || !uploadsEnabled || full) return;
          event.preventDefault();
          inputRef.current?.click();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description(TRIP_PHOTO_MAX_COUNT)}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {uploadsEnabled ? (
              /* Nút Thêm ảnh */
              <Button
                type="button"
                variant="secondary"
                disabled={busy || full}
                onClick={() => inputRef.current?.click()}
              >
                <Plus aria-hidden="true" />
                {t.addPhotos}
              </Button>
            ) : null}
            <span className="text-sm font-semibold tabular-nums text-muted-foreground">
              {photos.length} / {TRIP_PHOTO_MAX_COUNT}
            </span>
            {/* Ô chọn file ảnh */}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              aria-label={t.choosePhotos}
              onChange={(event) => void addFiles(event.target.files)}
            />
          </div>
          <p className="text-[0.8125rem] leading-5 text-muted-foreground">
            {!uploadsEnabled ? t.uploadsOff : isOwner ? t.uploadsNote : t.memberNote}
          </p>
        </div>

        {uploads.length > 0 ? (
          <div role="status">
            <ul aria-label={t.uploads} className="grid gap-1 text-sm">
              {uploads.map((row) => (
                <li key={row.id} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="max-w-[16rem] truncate font-semibold">{row.name}</span>
                  <span
                    className={cn(
                      row.status === "failed"
                        ? "font-semibold text-coral"
                        : "text-muted-foreground",
                    )}
                  >
                    {row.status === "failed" ? row.message : t.status[row.status]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm font-semibold text-coral">
            {error}
          </p>
        ) : null}

        {photos.length === 0 ? (
          <p className="rounded-card bg-surface-muted p-5 text-sm text-secondary-foreground">
            {t.empty}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label={t.list}>
            {photos.map((photo, index) => {
              const number = index + 1;
              const editing = editingId === photo.id;
              const confirming = confirmingId === photo.id;
              const working = workingId === photo.id;
              const canEdit = isOwner || photo.mine;
              const adder = photo.addedBy ?? t.someone;
              // Turning it off is always allowed; only the person who added it turns it on.
              const canShare = !photo.blocked && (photo.mine || photo.shareable);
              const shareNote = photo.blocked
                ? t.blocked
                : !canShare
                  ? t.onlyUploader(adder)
                  : null;
              return (
                <li
                  key={photo.id}
                  aria-label={t.photo(number)}
                  className="grid content-start gap-2 rounded-card bg-surface-muted p-2"
                >
                  <div className="relative aspect-square overflow-hidden rounded-control bg-surface">
                    <Image
                      src={photo.url}
                      alt={photo.caption ?? ""}
                      fill
                      sizes="(min-width: 640px) 12rem, 45vw"
                      className="object-cover"
                      unoptimized
                    />
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-foreground/75 px-2 py-0.5 text-xs font-bold tabular-nums text-background">
                      {index === 0 ? t.cover : number}
                    </span>
                  </div>

                  {editing ? (
                    /* Form sửa chú thích ảnh */
                    <form
                      className="grid gap-1.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveCaption(photo);
                      }}
                    >
                      {/* Ô nhập chú thích */}
                      <Input
                        aria-label={t.captionOf(number)}
                        value={draft}
                        maxLength={TRIP_PHOTO_CAPTION_MAX}
                        onChange={(event) => setDraft(event.target.value)}
                        autoFocus
                      />
                      <div className="flex gap-1.5">
                        {/* Nút Lưu chú thích */}
                        <Button type="submit" size="sm" disabled={working}>
                          {t.save}
                        </Button>
                        {/* Nút Hủy */}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                        >
                          {t.cancel}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <p className="min-h-5 truncate text-[0.8125rem] text-secondary-foreground">
                      {photo.caption ?? (
                        <span className="text-muted-foreground">{t.noCaption}</span>
                      )}
                    </p>
                  )}

                  {photo.mine ? null : (
                    <p className="truncate text-xs text-muted-foreground">{t.addedBy(adder)}</p>
                  )}
                  {canEdit ? (
                    <div className="grid gap-0.5">
                      <label className="flex min-h-8 items-center gap-2 text-[0.8125rem] font-semibold">
                        {/* Ô bật chia sẻ ảnh lên Khám phá */}
                        <input
                          type="checkbox"
                          checked={photo.shareable}
                          disabled={busy || !canShare}
                          aria-label={t.shareLabel(number)}
                          onChange={() => void toggleSharing(photo)}
                          className="size-4 shrink-0 accent-primary"
                        />
                        {t.share}
                      </label>
                      {shareNote ? (
                        <p className="text-xs leading-5 text-muted-foreground">{shareNote}</p>
                      ) : null}
                    </div>
                  ) : null}

                  {confirming ? (
                    <div role="group" aria-label={t.confirmLabel(number)} className="grid gap-1.5">
                      <p className="text-xs leading-5">{t.confirmText}</p>
                      <div className="flex gap-1.5">
                        {/* Nút xác nhận xóa ảnh */}
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={working}
                          onClick={() => void remove(photo)}
                        >
                          {t.delete}
                        </Button>
                        {/* Nút Hủy xóa */}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmingId(null)}
                        >
                          {t.cancel}
                        </Button>
                      </div>
                    </div>
                  ) : !editing && canEdit ? (
                    <div className="flex flex-wrap gap-1">
                      {index > 0 && isOwner ? (
                        /* Nút đưa ảnh lên đầu */
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={t.makeFirstLabel(number)}
                          onClick={() => void makeFirst(photo)}
                        >
                          <Star aria-hidden="true" />
                          {t.makeFirst}
                        </Button>
                      ) : null}
                      {/* Nút sửa chú thích */}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={t.editCaptionLabel(number)}
                        onClick={() => {
                          setDraft(photo.caption ?? "");
                          setEditingId(photo.id);
                        }}
                      >
                        <Pencil aria-hidden="true" />
                        {t.caption}
                      </Button>
                      {/* Nút xóa ảnh */}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={t.deleteLabel(number)}
                        onClick={() => setConfirmingId(photo.id)}
                      >
                        <Trash2 aria-hidden="true" />
                        {t.delete}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
