import "server-only";

import { randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import {
  PHOTO_ERRORS,
  TRIP_PHOTO_CONTENT_TYPES,
  TRIP_PHOTO_MAX_BYTES,
  TRIP_PHOTO_MAX_COUNT,
  TRIP_PHOTO_MAX_DIMENSION,
  TRIP_PHOTO_STORAGE_CAP_BYTES,
  hasImageMetadata,
  sniffImageType,
  type PhotoErrorCode,
  type TripPhotoContentType,
  type TripPhotoDto,
  type UpdateTripPhotoInput,
} from "@/modules/trips/domain/photos";
import { requireMembership } from "@/modules/trips/server/trip-access";
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import {
  PhotoStorageError,
  getPhotoStorage,
  type PhotoStorage,
} from "@/shared/storage/photo-storage";

// Wave D (plan 33 §4.3). Writes are OWNER-only (D-D1); any member may read.

export interface TripPhotoDependencies {
  /** Defaults to getPhotoStorage(); tests pass a memory store. */
  storage?: PhotoStorage | null;
}

const photoSelect = {
  id: true,
  url: true,
  width: true,
  height: true,
  caption: true,
  position: true,
  createdAt: true,
} satisfies Prisma.TripPhotoSelect;

type PhotoRow = Prisma.TripPhotoGetPayload<{ select: typeof photoSelect }>;

/** Đổi dòng ảnh thành dữ liệu trả về. */
function toDto(row: PhotoRow): TripPhotoDto {
  return {
    id: row.id,
    url: row.url,
    width: row.width,
    height: row.height,
    caption: row.caption,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Tạo lỗi về ảnh theo mã. */
function photoError(code: PhotoErrorCode): AppError {
  return new AppError(PHOTO_ERRORS[code]);
}

/** Ghi log thao tác ảnh. */
function logLine(fields: Record<string, unknown>): void {
  // Metadata only: never a URL or a caption.
  console.info(JSON.stringify({ level: "info", ...fields }));
}

/** Khóa chuyến đi trong transaction. */
async function lockTrip(transaction: Prisma.TransactionClient, tripId: string): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (!rows.length) {
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  }
}

/** Lấy nơi lưu ảnh đang cấu hình. */
function resolveStorage(dependencies: TripPhotoDependencies): PhotoStorage | null {
  return dependencies.storage === undefined ? getPhotoStorage() : dependencies.storage;
}

/** Lấy danh sách ảnh của chuyến đi. */
export async function listTripPhotos(userId: string, tripId: string): Promise<TripPhotoDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    const rows = await transaction.tripPhoto.findMany({
      where: { tripId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: photoSelect,
    });
    return rows.map(toDto);
  });
}

export interface UploadTripPhotoInput {
  bytes: Uint8Array;
  contentType: string;
  width: number;
  height: number;
}

/** Kiểm tra file ảnh tải lên hợp lệ. */
function validateUpload(input: UploadTripPhotoInput): TripPhotoContentType {
  const { bytes, contentType, width, height } = input;
  if (!(TRIP_PHOTO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw photoError("PHOTO_UNSUPPORTED_TYPE");
  }
  const declared = contentType as TripPhotoContentType;
  if (bytes.length > TRIP_PHOTO_MAX_BYTES) {
    throw new AppError({
      code: "REQUEST_TOO_LARGE",
      message: "Request body is too large.",
      status: 413,
    });
  }
  const dimensionsOk = [width, height].every(
    (side) => Number.isInteger(side) && side >= 1 && side <= TRIP_PHOTO_MAX_DIMENSION,
  );
  if (
    bytes.length === 0 ||
    !dimensionsOk ||
    sniffImageType(bytes) !== declared ||
    hasImageMetadata(bytes, declared)
  ) {
    throw photoError("PHOTO_INVALID");
  }
  return declared;
}

/** Tải ảnh lên và lưu thông tin. */
export async function uploadTripPhoto(
  userId: string,
  tripId: string,
  input: UploadTripPhotoInput,
  dependencies: TripPhotoDependencies = {},
): Promise<TripPhotoDto> {
  const startedAt = Date.now();
  await prisma.$transaction((transaction) => requireMembership(transaction, userId, tripId, true));
  const storage = resolveStorage(dependencies);
  if (!storage) throw photoError("PHOTO_STORAGE_UNAVAILABLE");
  const contentType = validateUpload(input);

  // Cheap checks first, so a full Trip or a full store never uploads a file.
  await prisma.$transaction(async (transaction) => {
    const [count, total] = await Promise.all([
      transaction.tripPhoto.count({ where: { tripId } }),
      transaction.tripPhoto.aggregate({ _sum: { sizeBytes: true } }),
    ]);
    if (count >= TRIP_PHOTO_MAX_COUNT) throw photoError("PHOTO_LIMIT_REACHED");
    if ((total._sum.sizeBytes ?? 0) + input.bytes.length > TRIP_PHOTO_STORAGE_CAP_BYTES) {
      throw photoError("PHOTO_STORAGE_FULL");
    }
  });

  const photoId = randomUUID();
  const extension = contentType === "image/webp" ? "webp" : "jpg";
  let stored;
  try {
    stored = await storage.put(`trips/${photoId}.${extension}`, input.bytes, contentType);
  } catch (error) {
    if (error instanceof PhotoStorageError) {
      logUnexpectedError(error, { route: "trip-photo:put" });
      throw photoError("PHOTO_STORAGE_UNAVAILABLE");
    }
    throw error;
  }

  try {
    const row = await prisma.$transaction(async (transaction) => {
      await requireMembership(transaction, userId, tripId, true);
      await lockTrip(transaction, tripId);
      const count = await transaction.tripPhoto.count({ where: { tripId } });
      if (count >= TRIP_PHOTO_MAX_COUNT) throw photoError("PHOTO_LIMIT_REACHED");
      return transaction.tripPhoto.create({
        data: {
          id: photoId,
          tripId,
          uploadedBy: userId,
          storageKey: stored.storageKey,
          url: stored.url,
          contentType,
          sizeBytes: input.bytes.length,
          width: input.width,
          height: input.height,
          position: count,
        },
        select: photoSelect,
      });
    });
    logLine({
      event: "trip_photo_uploaded",
      tripId,
      sizeBytes: input.bytes.length,
      contentType,
      durationMs: Date.now() - startedAt,
    });
    return toDto(row);
  } catch (error) {
    // The row was not written (limit reached by a parallel upload, lost access, DB error): do not
    // keep the file.
    await deleteStoredFiles([stored.storageKey], storage);
    throw error;
  }
}

/** The Trip's published plan, whose static page shows the published photos (plan 36 G-D6). */
/** Lấy id plan công khai của chuyến đi. */
async function publishedPlanId(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<string | null> {
  const plan = await transaction.publicPlan.findFirst({
    where: { sourceTripId: tripId, status: "PUBLISHED" },
    select: { id: true },
  });
  return plan?.id ?? null;
}

/** Sửa chú thích hoặc trạng thái công khai của ảnh. */
export async function updateTripPhoto(
  userId: string,
  tripId: string,
  photoId: string,
  input: UpdateTripPhotoInput,
): Promise<TripPhotoDto> {
  const { photo, publicPlanId } = await prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    const existing = await transaction.tripPhoto.findFirst({
      where: { id: photoId, tripId },
      select: { id: true, publishedPosition: true },
    });
    if (!existing) throw photoError("PHOTO_NOT_FOUND");
    const row = await transaction.tripPhoto.update({
      where: { id: photoId },
      data: { caption: input.caption },
      select: photoSelect,
    });
    return {
      photo: toDto(row),
      publicPlanId:
        existing.publishedPosition === null ? null : await publishedPlanId(transaction, tripId),
    };
  });
  // A public photo's caption shows on the plan's static page.
  if (publicPlanId) revalidatePublicPlanPage(publicPlanId);
  return photo;
}

/** `photoIds` must be exactly the Trip's current photos; the array order becomes the order. */
/** Sắp xếp lại thứ tự ảnh. */
export async function reorderTripPhotos(
  userId: string,
  tripId: string,
  photoIds: string[],
): Promise<TripPhotoDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    await lockTrip(transaction, tripId);
    const current = await transaction.tripPhoto.findMany({
      where: { tripId },
      select: { id: true },
    });
    const known = new Set(current.map((photo) => photo.id));
    if (known.size !== photoIds.length || photoIds.some((id) => !known.has(id))) {
      throw photoError("PHOTO_ORDER_MISMATCH");
    }
    for (const [position, id] of photoIds.entries()) {
      await transaction.tripPhoto.update({ where: { id }, data: { position } });
    }
    const rows = await transaction.tripPhoto.findMany({
      where: { tripId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: photoSelect,
    });
    return rows.map(toDto);
  });
}

/** Best effort: the rows are already gone, so a failure only leaves a file for photo-orphans. */
/** Xóa file ảnh khỏi nơi lưu. */
export async function deleteStoredFiles(
  storageKeys: string[],
  storage: PhotoStorage | null = getPhotoStorage(),
): Promise<void> {
  if (storageKeys.length === 0) return;
  if (!storage) {
    logLine({ event: "trip_photo_blob_delete_skipped", count: storageKeys.length });
    return;
  }
  try {
    await storage.delete(storageKeys);
  } catch (error) {
    logLine({ event: "trip_photo_blob_delete_failed", count: storageKeys.length });
    if (!(error instanceof PhotoStorageError)) logUnexpectedError(error, { route: "trip-photo" });
  }
}

/** Xóa ảnh. */
export async function deleteTripPhoto(
  userId: string,
  tripId: string,
  photoId: string,
  dependencies: TripPhotoDependencies = {},
): Promise<void> {
  const { storageKey, publicPlanId } = await prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    await lockTrip(transaction, tripId);
    const photo = await transaction.tripPhoto.findFirst({
      where: { id: photoId, tripId },
      select: { id: true, storageKey: true, position: true, publishedPosition: true },
    });
    if (!photo) throw photoError("PHOTO_NOT_FOUND");
    await transaction.tripPhoto.delete({ where: { id: photo.id } });
    await transaction.tripPhoto.updateMany({
      where: { tripId, position: { gt: photo.position } },
      data: { position: { decrement: 1 } },
    });
    if (photo.publishedPosition !== null) {
      await transaction.tripPhoto.updateMany({
        where: { tripId, publishedPosition: { gt: photo.publishedPosition } },
        data: { publishedPosition: { decrement: 1 } },
      });
    }
    return {
      storageKey: photo.storageKey,
      publicPlanId:
        photo.publishedPosition === null ? null : await publishedPlanId(transaction, tripId),
    };
  });
  // After the commit: the photo is gone from the Trip and from Explore at once (D-D8), and from
  // the plan's static page (plan 36 G-D6).
  if (publicPlanId) revalidatePublicPlanPage(publicPlanId);
  await deleteStoredFiles([storageKey], resolveStorage(dependencies));
}
