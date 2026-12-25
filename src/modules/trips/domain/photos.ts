import { z } from "zod";

// Wave D (plan 33 §4.1). Pure: no server or browser APIs, so the client resize step and the server
// checks share the same limits.

export const TRIP_PHOTO_MAX_COUNT = 10;
export const TRIP_PHOTO_MAX_BYTES = 1_500_000;
/** Long edge the browser resizes to (D-D10). */
export const TRIP_PHOTO_MAX_EDGE = 1600;
/** Largest width or height the server accepts. */
export const TRIP_PHOTO_MAX_DIMENSION = 4096;
export const TRIP_PHOTO_CAPTION_MAX = 80;
/** Total stored bytes across every TripPhoto: keeps Blob under the 1 GB Hobby limit (D-D12). */
export const TRIP_PHOTO_STORAGE_CAP_BYTES = 900_000_000;
export const TRIP_PHOTO_CONTENT_TYPES = ["image/webp", "image/jpeg"] as const;
export type TripPhotoContentType = (typeof TRIP_PHOTO_CONTENT_TYPES)[number];

export interface TripPhotoDto {
  id: string;
  url: string;
  width: number;
  height: number;
  caption: string | null;
  /** 0-based; 0 is the cover. */
  position: number;
  createdAt: string;
  /** The reader added it: they may edit, delete and share it. */
  mine: boolean;
  /** Who added it; null when the account has no name. */
  addedBy: string | null;
  /** Goes public when the owner next shares the trip (plan 41 L21). */
  shareable: boolean;
  /** An admin removed it from Explore: it stays in the trip and cannot be shared again. */
  blocked: boolean;
}

/** What public pages and cover slots need: no user id, no storage key. */
export interface PhotoViewDto {
  url: string;
  width: number;
  height: number;
  caption: string | null;
}

export const PHOTO_ERRORS = {
  PHOTO_LIMIT_REACHED: {
    code: "PHOTO_LIMIT_REACHED",
    status: 409,
    message: `This trip already has ${TRIP_PHOTO_MAX_COUNT} photos.`,
  },
  PHOTO_UNSUPPORTED_TYPE: {
    code: "PHOTO_UNSUPPORTED_TYPE",
    status: 415,
    message: "Use a JPEG, PNG, WebP or HEIC photo.",
  },
  PHOTO_INVALID: {
    code: "PHOTO_INVALID",
    status: 400,
    message: "This photo could not be read. Try another one.",
  },
  PHOTO_STORAGE_FULL: {
    code: "PHOTO_STORAGE_FULL",
    status: 503,
    message: "Photo storage is full for now. Try again later.",
  },
  PHOTO_STORAGE_UNAVAILABLE: {
    code: "PHOTO_STORAGE_UNAVAILABLE",
    status: 503,
    message: "Photos are not available right now. Try again later.",
  },
  PHOTO_NOT_FOUND: { code: "PHOTO_NOT_FOUND", status: 404, message: "Photo not found." },
  PHOTO_BLOCKED: {
    code: "PHOTO_BLOCKED",
    status: 409,
    message: "This photo was removed from Explore and cannot be shared again.",
  },
  PHOTO_ORDER_MISMATCH: {
    code: "PHOTO_ORDER_MISMATCH",
    status: 409,
    message: "The photo list changed. Reload and try again.",
  },
} as const;

export type PhotoErrorCode = keyof typeof PHOTO_ERRORS;

/** Empty or whitespace-only becomes null. */
export const updateTripPhotoSchema = z
  .strictObject({
    caption: z
      .union([z.string().trim().max(TRIP_PHOTO_CAPTION_MAX), z.null()])
      .transform((value) => (value === null || value === "" ? null : value))
      .optional(),
    shareable: z.boolean().optional(),
  })
  .refine((input) => input.caption !== undefined || input.shareable !== undefined, {
    message: "Send a caption or shareable.",
  });

export const reorderTripPhotosSchema = z.strictObject({
  photoIds: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(TRIP_PHOTO_MAX_COUNT)
    .refine((ids) => new Set(ids).size === ids.length, "Photo ids must be unique."),
});

/** Query of `POST /trips/:id/photos`: the size the browser measured after resizing. */
export const photoDimensionsSchema = z.object({
  width: z.coerce.number().int().min(1).max(TRIP_PHOTO_MAX_DIMENSION),
  height: z.coerce.number().int().min(1).max(TRIP_PHOTO_MAX_DIMENSION),
});

export type UpdateTripPhotoInput = z.output<typeof updateTripPhotoSchema>;
export type ReorderTripPhotosInput = z.output<typeof reorderTripPhotosSchema>;

/** Resize target keeping the aspect ratio: the long edge becomes min(longEdge, maxEdge). */
/** Thu nhỏ kích thước ảnh theo cạnh dài tối đa. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxEdge) return { width, height };
  const scale = maxEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Đọc vài byte thành chữ. */
function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = "";
  for (let index = start; index < start + length && index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

/** "image/webp" or "image/jpeg" from the first bytes, or null. */
/** Nhận loại ảnh từ nội dung file. */
export function sniffImageType(bytes: Uint8Array): TripPhotoContentType | null {
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

/** Kiểm tra ảnh JPEG còn thông tin ẩn (EXIF). */
function jpegHasMetadata(bytes: Uint8Array): boolean {
  let index = 2;
  while (index + 4 <= bytes.length) {
    if (bytes[index] !== 0xff) return true;
    const marker = bytes[index + 1] ?? 0;
    if (marker === 0xff) {
      index += 1; // fill byte
      continue;
    }
    if (marker === 0xda) return false; // start of scan: metadata segments are all before it
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      index += 2;
      continue;
    }
    const length = ((bytes[index + 2] ?? 0) << 8) | (bytes[index + 3] ?? 0);
    if (length < 2) return true;
    if (marker === 0xe1) {
      const payload = ascii(bytes, index + 4, 29);
      if (payload.startsWith("Exif\0\0") || payload.startsWith("http://ns.adobe.com/xap/")) {
        return true;
      }
    }
    index += 2 + length;
  }
  return true; // no start-of-scan before the end: malformed
}

/** Kiểm tra ảnh WebP còn thông tin ẩn. */
function webpHasMetadata(bytes: Uint8Array): boolean {
  let index = 12;
  while (index + 8 <= bytes.length) {
    const kind = ascii(bytes, index, 4);
    const size =
      (bytes[index + 4] ?? 0) |
      ((bytes[index + 5] ?? 0) << 8) |
      ((bytes[index + 6] ?? 0) << 16) |
      ((bytes[index + 7] ?? 0) << 24);
    if (kind === "EXIF" || kind === "XMP ") return true;
    // VP8X flags: 0x08 = EXIF present, 0x04 = XMP present.
    if (kind === "VP8X" && ((bytes[index + 8] ?? 0) & 0x0c) !== 0) return true;
    if (size < 0) return true;
    index += 8 + size + (size & 1);
  }
  return index !== bytes.length; // a chunk running past the end is malformed
}

/**
 * True when the file carries EXIF or XMP (location, camera, time), or cannot be walked: JPEG APP1
 * segments starting "Exif\0\0" or the XMP namespace, WebP "EXIF"/"XMP " chunks or the VP8X flags.
 * Re-encoding through a canvas drops them; the server rejects whatever still has them.
 */
/** Kiểm tra ảnh còn thông tin ẩn. */
export function hasImageMetadata(bytes: Uint8Array, type: TripPhotoContentType): boolean {
  return type === "image/jpeg" ? jpegHasMetadata(bytes) : webpHasMetadata(bytes);
}
