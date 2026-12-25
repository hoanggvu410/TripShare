import {
  PHOTO_ERRORS,
  type PhotoErrorCode,
  type TripPhotoDto,
} from "@/modules/trips/domain/photos";
import { tripsMessages } from "@/modules/trips/ui/messages";
import type { PreparedPhoto } from "@/modules/trips/ui/photos/prepare-photo";
import type { Locale } from "@/shared/i18n/locales";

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

/** Tạo địa chỉ API ảnh của chuyến đi. */
const photosUrl = (tripId: string) => `/api/v1/trips/${encodeURIComponent(tripId)}/photos`;

/** Đổi phản hồi lỗi thành đối tượng lỗi ảnh. */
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

/** Gửi yêu cầu ảnh, lỗi mạng thì báo lỗi. */
async function send(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    // Gọi API chung cho các API ảnh.
    response = await fetch(url, init);
  } catch {
    throw new PhotosApiError("Network error.", 0);
  }
  if (!response.ok) throw await failure(response);
  return response;
}

/** Tạo tùy chọn gửi dạng JSON. */
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Tải một ảnh lên. */
export async function uploadPhoto(tripId: string, photo: PreparedPhoto): Promise<TripPhotoDto> {
  const query = new URLSearchParams({ width: String(photo.width), height: String(photo.height) });
  // Gọi API POST /api/v1/trips/{tripId}/photos: tải ảnh lên.
  const response = await send(`${photosUrl(tripId)}?${query}`, {
    method: "POST",
    headers: { "content-type": photo.contentType },
    body: photo.blob,
  });
  return (await response.json()) as TripPhotoDto;
}

/** Gửi thứ tự ảnh mới. */
export async function reorderPhotos(tripId: string, photoIds: string[]): Promise<TripPhotoDto[]> {
  // Gọi API PUT /api/v1/trips/{tripId}/photos/order: sắp xếp ảnh.
  const response = await send(`${photosUrl(tripId)}/order`, json("PUT", { photoIds }));
  return (await response.json()) as TripPhotoDto[];
}

/** Sửa chú thích ảnh. */
export async function updatePhotoCaption(
  tripId: string,
  photoId: string,
  caption: string | null,
): Promise<TripPhotoDto> {
  // Gọi API PATCH /api/v1/trips/{tripId}/photos/{photoId}: sửa chú thích.
  const response = await send(
    `${photosUrl(tripId)}/${encodeURIComponent(photoId)}`,
    json("PATCH", { caption }),
  );
  return (await response.json()) as TripPhotoDto;
}

/** Bật hoặc tắt việc công khai một ảnh khi chia sẻ chuyến đi. */
export async function updatePhotoSharing(
  tripId: string,
  photoId: string,
  shareable: boolean,
): Promise<TripPhotoDto> {
  // Gọi API PATCH /api/v1/trips/{tripId}/photos/{photoId}: bật, tắt chia sẻ ảnh.
  const response = await send(
    `${photosUrl(tripId)}/${encodeURIComponent(photoId)}`,
    json("PATCH", { shareable }),
  );
  return (await response.json()) as TripPhotoDto;
}

/** Xóa ảnh. */
export async function deletePhoto(tripId: string, photoId: string): Promise<void> {
  // Gọi API DELETE /api/v1/trips/{tripId}/photos/{photoId}: xóa ảnh.
  await send(`${photosUrl(tripId)}/${encodeURIComponent(photoId)}`, { method: "DELETE" });
}

/** Lấy danh sách ảnh. */
export async function fetchPhotos(tripId: string): Promise<TripPhotoDto[]> {
  // Gọi API GET /api/v1/trips/{tripId}/photos: lấy danh sách ảnh.
  const response = await send(photosUrl(tripId), { cache: "no-store" });
  return (await response.json()) as TripPhotoDto[];
}

/**
 * Words for the person, by error code first, then by status. Never the raw server text.
 * `locale` picks the language (plan 39); English is the default.
 */
/** Đổi lỗi ảnh thành thông báo. */
export function describePhotoError(
  error: unknown,
  fallback?: string,
  locale: Locale = "en",
): string {
  const t = tripsMessages[locale].photoErrors;
  const otherwise = fallback ?? t.addFailed;
  if (!(error instanceof PhotosApiError)) return otherwise;
  if (error.status === 429) {
    const minutes = error.retryAfterSeconds ? Math.ceil(error.retryAfterSeconds / 60) : null;
    return minutes ? t.rateLimitedIn(minutes) : t.rateLimited;
  }
  if (error.status === 413) return t.tooLarge;
  if (error.status === 401) return t.signIn;
  if (error.status === 403) return t.ownerOnly;
  if (error.status === 404 && error.code === "TRIP_NOT_FOUND") return t.tripGone;
  const known =
    error.code && Object.hasOwn(PHOTO_ERRORS, error.code) ? (error.code as PhotoErrorCode) : null;
  return known ? t.codes[known] : otherwise;
}
