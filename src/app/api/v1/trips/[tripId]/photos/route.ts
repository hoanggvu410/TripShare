import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import {
  PHOTO_ERRORS,
  TRIP_PHOTO_MAX_BYTES,
  photoDimensionsSchema,
} from "@/modules/trips/domain/photos";
import { listTripPhotos, uploadTripPhoto } from "@/modules/trips/server";
import { AppError } from "@/shared/http/errors";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, readLimitedBytes } from "@/shared/http/route";
import { isPhotoStorageEnabled } from "@/shared/storage/photo-storage";

// Wave D (plan 33 §4.3): one resized photo per request, well under the 4.5 MB Function body limit.
export const maxDuration = 30;

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/photos: lấy danh sách ảnh của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listTripPhotos(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/photos: tải ảnh mới lên. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    // Without a store nothing is counted: the feature is simply off (D-D14).
    if (!isPhotoStorageEnabled()) throw new AppError(PHOTO_ERRORS.PHOTO_STORAGE_UNAVAILABLE);
    const { width, height } = photoDimensionsSchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const contentType = (request.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    // The global day limit is counted only after the user's own limits pass (like the assistant).
    await enforceRateLimits([
      { rule: RATE_LIMITS.photoUploadHour, subject: user.id },
      { rule: RATE_LIMITS.photoUploadDay, subject: user.id },
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.photoUploadGlobalDay, subject: "global" }]);
    const bytes = await readLimitedBytes(request, TRIP_PHOTO_MAX_BYTES);
    const photo = await uploadTripPhoto(user.id, tripId, { bytes, contentType, width, height });
    return NextResponse.json(photo, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
