import {
  PHOTO_ERRORS,
  type PhotoErrorCode,
  type TripPhotoDto,
} from "@/modules/trips/domain/photos";
import type { PreparedPhoto } from "@/modules/trips/ui/photos/prepare-photo";

// Wave D (plan 33 §4.3): thin client for the trip photo routes.

export class PhotosApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "PhotosApiError";
  }
}

const photosUrl = (tripId: string) => `/api/v1/trips/${encodeURIComponent(tripId)}/photos`;

async function failure(response: Response): Promise<PhotosApiError> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  const retryAfter = Number(response.headers.get("retry-after"));
  return new PhotosApiError(
    payload?.error?.message ?? `Request failed (${response.status}).`,
    response.status,
    payload?.error?.code,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  );
}

async function send(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new PhotosApiError("Network error.", 0);
  }
  if (!response.ok) throw await failure(response);
  return response;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function uploadPhoto(tripId: string, photo: PreparedPhoto): Promise<TripPhotoDto> {
  const query = new URLSearchParams({ width: String(photo.width), height: String(photo.height) });
  const response = await send(`${photosUrl(tripId)}?${query}`, {
    method: "POST",
    headers: { "content-type": photo.contentType },
    body: photo.blob,
  });
  return (await response.json()) as TripPhotoDto;
}

export async function reorderPhotos(tripId: string, photoIds: string[]): Promise<TripPhotoDto[]> {
  const response = await send(`${photosUrl(tripId)}/order`, json("PUT", { photoIds }));
  return (await response.json()) as TripPhotoDto[];
}

export async function updatePhotoCaption(
  tripId: string,
  photoId: string,
  caption: string | null,
): Promise<TripPhotoDto> {
  const response = await send(
    `${photosUrl(tripId)}/${encodeURIComponent(photoId)}`,
    json("PATCH", { caption }),
  );
  return (await response.json()) as TripPhotoDto;
}

export async function deletePhoto(tripId: string, photoId: string): Promise<void> {
  await send(`${photosUrl(tripId)}/${encodeURIComponent(photoId)}`, { method: "DELETE" });
}

export async function fetchPhotos(tripId: string): Promise<TripPhotoDto[]> {
  const response = await send(photosUrl(tripId), { cache: "no-store" });
  return (await response.json()) as TripPhotoDto[];
}

/** Words for the person, by error code first, then by status. Never the raw server text. */
export function describePhotoError(
  error: unknown,
  fallback = "Could not add this photo. Try again.",
): string {
  if (!(error instanceof PhotosApiError)) return fallback;
  if (error.status === 429) {
    const minutes = error.retryAfterSeconds ? Math.ceil(error.retryAfterSeconds / 60) : null;
    return minutes
      ? `You've added a lot of photos. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
      : "You've added a lot of photos. Try again later.";
  }
  if (error.status === 413) return "This photo is too large. Try a smaller one.";
  if (error.status === 401) return "Sign in again to add photos.";
  if (error.status === 403) return "Only the trip owner can change photos.";
  if (error.status === 404 && error.code === "TRIP_NOT_FOUND") return "This trip no longer exists.";
  const known = error.code ? PHOTO_ERRORS[error.code as PhotoErrorCode] : undefined;
  return known?.message ?? fallback;
}
