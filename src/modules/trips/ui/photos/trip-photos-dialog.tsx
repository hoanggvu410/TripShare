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
  uploadPhoto,
  PhotosApiError,
} from "@/modules/trips/ui/photos/photos-api";
import { PreparePhotoError, preparePhoto } from "@/modules/trips/ui/photos/prepare-photo";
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

const renumber = (photos: TripPhotoDto[]) =>
  photos.map((photo, position) => ({ ...photo, position }));

const STATUS_TEXT: Record<Exclude<UploadRow["status"], "failed">, string> = {
  preparing: "Preparing…",
  uploading: "Uploading…",
  added: "Added",
};

/** The owner's photo manager (plan 33 §4.5): add, make first, edit the caption, delete. */
export function TripPhotosDialog({
  tripId,
  open,
  onOpenChange,
  photos,
  setPhotos,
  uploadsEnabled,
  pickOnOpen = false,
}: TripPhotosDialogProps) {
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

  const patchRow = (id: number, patch: Partial<UploadRow>) =>
    setUploads((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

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
            { id, name: file.name, status: "failed", message: "This trip already has 10 photos." },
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
            message: cause instanceof PreparePhotoError ? cause.message : describePhotoError(cause),
          });
          // A rate limit or a lost store will fail the rest of the batch the same way.
          if (cause instanceof PhotosApiError && [429, 503].includes(cause.status)) break;
        }
      }
    } finally {
      setAdding(false);
    }
  }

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
      setError(describePhotoError(cause, "Could not change the order. Try again."));
    } finally {
      setWorkingId(null);
    }
  }

  async function saveCaption(photo: TripPhotoDto) {
    if (busy) return;
    setWorkingId(photo.id);
    setError(null);
    try {
      const saved = await updatePhotoCaption(tripId, photo.id, draft.trim() || null);
      setPhotos((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setEditingId(null);
    } catch (cause) {
      setError(describePhotoError(cause, "Could not save the caption. Try again."));
    } finally {
      setWorkingId(null);
    }
  }

  async function remove(photo: TripPhotoDto) {
    if (busy) return;
    setWorkingId(photo.id);
    setError(null);
    try {
      await deletePhoto(tripId, photo.id);
      setPhotos((current) => renumber(current.filter((item) => item.id !== photo.id)));
      setConfirmingId(null);
    } catch (cause) {
      setError(describePhotoError(cause, "Could not delete this photo. Try again."));
    } finally {
      setWorkingId(null);
    }
  }

  return (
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
          <DialogTitle>Trip photos</DialogTitle>
          <DialogDescription>
            Up to {TRIP_PHOTO_MAX_COUNT} photos. The first one is the trip&apos;s cover.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {uploadsEnabled ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy || full}
                onClick={() => inputRef.current?.click()}
              >
                <Plus aria-hidden="true" />
                Add photos
              </Button>
            ) : null}
            <span className="text-sm font-semibold tabular-nums text-muted-foreground">
              {photos.length} / {TRIP_PHOTO_MAX_COUNT}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              aria-label="Choose photos"
              onChange={(event) => void addFiles(event.target.files)}
            />
          </div>
          <p className="text-[0.8125rem] leading-5 text-muted-foreground">
            {uploadsEnabled
              ? "Photos are resized and location data is removed. When you share this trip to Explore, its photos are public."
              : "Photo uploads are not available right now. You can still reorder or delete photos."}
          </p>
        </div>

        {uploads.length > 0 ? (
          <div role="status">
            <ul aria-label="Uploads" className="grid gap-1 text-sm">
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
                    {row.status === "failed" ? row.message : STATUS_TEXT[row.status]}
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
            No photos yet.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Photos">
            {photos.map((photo, index) => {
              const number = index + 1;
              const editing = editingId === photo.id;
              const confirming = confirmingId === photo.id;
              const working = workingId === photo.id;
              return (
                <li
                  key={photo.id}
                  aria-label={`Photo ${number}`}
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
                      {index === 0 ? "Cover" : number}
                    </span>
                  </div>

                  {editing ? (
                    <form
                      className="grid gap-1.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveCaption(photo);
                      }}
                    >
                      <Input
                        aria-label={`Caption of photo ${number}`}
                        value={draft}
                        maxLength={TRIP_PHOTO_CAPTION_MAX}
                        onChange={(event) => setDraft(event.target.value)}
                        autoFocus
                      />
                      <div className="flex gap-1.5">
                        <Button type="submit" size="sm" disabled={working}>
                          Save
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <p className="min-h-5 truncate text-[0.8125rem] text-secondary-foreground">
                      {photo.caption ?? <span className="text-muted-foreground">No caption</span>}
                    </p>
                  )}

                  {confirming ? (
                    <div
                      role="group"
                      aria-label={`Delete photo ${number}?`}
                      className="grid gap-1.5"
                    >
                      <p className="text-xs leading-5">
                        Delete this photo? It is removed from the trip and from Explore.
                      </p>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={working}
                          onClick={() => void remove(photo)}
                        >
                          Delete
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : !editing ? (
                    <div className="flex flex-wrap gap-1">
                      {index > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Make photo ${number} first`}
                          onClick={() => void makeFirst(photo)}
                        >
                          <Star aria-hidden="true" />
                          First
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Edit caption of photo ${number}`}
                        onClick={() => {
                          setDraft(photo.caption ?? "");
                          setEditingId(photo.id);
                        }}
                      >
                        <Pencil aria-hidden="true" />
                        Caption
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Delete photo ${number}`}
                        onClick={() => setConfirmingId(photo.id)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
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
