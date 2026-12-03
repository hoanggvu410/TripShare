import {
  TRIP_PHOTO_MAX_BYTES,
  TRIP_PHOTO_MAX_EDGE,
  fitWithin,
  type TripPhotoContentType,
} from "@/modules/trips/domain/photos";

// Wave D (plan 33 D-D10): the photo is resized and re-encoded in the browser before it is sent.
// Drawing it on a canvas and encoding that drops EXIF (location, camera, time) for good, and one
// small file per photo keeps Vercel Blob far under its free limits. Nothing is kept in the browser.

/** Larger originals are refused outright: decoding them could freeze a phone. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

const WEBP_QUALITY = 0.82;
const JPEG_QUALITY = 0.85;
const RETRY_QUALITY = 0.7;

export type PreparePhotoErrorCode = "unsupported" | "too_big";

export class PreparePhotoError extends Error {
  constructor(readonly code: PreparePhotoErrorCode) {
    super(
      code === "unsupported"
        ? "This photo format isn't supported here. Try a JPEG or PNG."
        : "This photo is still too large after resizing. Try a smaller one.",
    );
    this.name = "PreparePhotoError";
  }
}

export interface PreparedPhoto {
  blob: Blob;
  width: number;
  height: number;
  contentType: TripPhotoContentType;
}

/** Xuất canvas thành file ảnh nén. */
function encode(
  canvas: HTMLCanvasElement,
  type: TripPhotoContentType,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Resizes to at most 1600 px on the long edge and encodes WebP (JPEG where WebP is missing). */
/** Thu nhỏ và nén ảnh trước khi tải lên. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (file.size > MAX_SOURCE_BYTES) throw new PreparePhotoError("unsupported");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PreparePhotoError("unsupported");
  }

  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, TRIP_PHOTO_MAX_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new PreparePhotoError("unsupported");
    // Transparent pixels (PNG) would turn black in a JPEG; a white sheet is what a print has.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    let blob = await encode(canvas, "image/webp", WEBP_QUALITY);
    let contentType: TripPhotoContentType = "image/webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await encode(canvas, "image/jpeg", JPEG_QUALITY);
      contentType = "image/jpeg";
    }
    if (!blob) throw new PreparePhotoError("unsupported");
    if (blob.size > TRIP_PHOTO_MAX_BYTES) {
      blob = await encode(canvas, contentType, RETRY_QUALITY);
    }
    if (!blob || blob.size > TRIP_PHOTO_MAX_BYTES) throw new PreparePhotoError("too_big");
    return { blob, width, height, contentType };
  } finally {
    bitmap.close?.();
  }
}
