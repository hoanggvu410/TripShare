import { describe, expect, it } from "vitest";

import {
  PHOTO_ERRORS,
  fitWithin,
  hasImageMetadata,
  photoDimensionsSchema,
  reorderTripPhotosSchema,
  sniffImageType,
  updateTripPhotoSchema,
} from "@/modules/trips/domain/photos";

const text = (value: string) => Array.from(value, (char) => char.charCodeAt(0));
const u32le = (value: number) => [
  value & 255,
  (value >> 8) & 255,
  (value >> 16) & 255,
  value >> 24,
];

/** A JPEG with the given segments between SOI and a minimal start of scan. */
function jpeg(...segments: Array<{ marker: number; payload: number[] }>): Uint8Array {
  const body = segments.flatMap(({ marker, payload }) => {
    const length = payload.length + 2;
    return [0xff, marker, length >> 8, length & 255, ...payload];
  });
  return Uint8Array.from([0xff, 0xd8, ...body, 0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
}

const JFIF = { marker: 0xe0, payload: [...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0] };
const EXIF = { marker: 0xe1, payload: [...text("Exif\0\0"), 0x49, 0x49, 0x2a, 0x00] };
const XMP = { marker: 0xe1, payload: text("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>") };

function chunk(kind: string, payload: number[]): number[] {
  const padding = payload.length % 2 === 1 ? [0] : [];
  return [...text(kind), ...u32le(payload.length), ...payload, ...padding];
}

function webp(...chunks: number[][]): Uint8Array {
  const body = [...text("WEBP"), ...chunks.flat()];
  return Uint8Array.from([...text("RIFF"), ...u32le(body.length), ...body]);
}

const VP8 = chunk("VP8 ", [1, 2, 3, 4, 5]);

describe("sniffImageType", () => {
  it("recognises WebP and JPEG by their first bytes", () => {
    expect(sniffImageType(webp(VP8))).toBe("image/webp");
    expect(sniffImageType(jpeg(JFIF))).toBe("image/jpeg");
  });

  it("rejects everything else, including PNG, HEIC, text and short input", () => {
    expect(sniffImageType(Uint8Array.from([0x89, ...text("PNG\r\n")]))).toBeNull();
    expect(sniffImageType(Uint8Array.from([0, 0, 0, 24, ...text("ftypheic")]))).toBeNull();
    expect(sniffImageType(Uint8Array.from(text("<svg></svg>")))).toBeNull();
    expect(sniffImageType(Uint8Array.from(text("RIFF")))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("hasImageMetadata", () => {
  it("accepts a clean JPEG (JFIF only) and a clean WebP", () => {
    expect(hasImageMetadata(jpeg(JFIF), "image/jpeg")).toBe(false);
    expect(hasImageMetadata(webp(VP8), "image/webp")).toBe(false);
  });

  it("flags JPEG EXIF and XMP segments, wherever they sit before the scan", () => {
    expect(hasImageMetadata(jpeg(JFIF, EXIF), "image/jpeg")).toBe(true);
    expect(hasImageMetadata(jpeg(EXIF, JFIF), "image/jpeg")).toBe(true);
    expect(hasImageMetadata(jpeg(JFIF, XMP), "image/jpeg")).toBe(true);
  });

  it("ignores an APP1 segment that is neither EXIF nor XMP", () => {
    const other = { marker: 0xe1, payload: text("something else entirely") };
    expect(hasImageMetadata(jpeg(JFIF, other), "image/jpeg")).toBe(false);
  });

  it("flags WebP EXIF and XMP chunks and the VP8X metadata flags", () => {
    expect(hasImageMetadata(webp(VP8, chunk("EXIF", [1, 2, 3, 4])), "image/webp")).toBe(true);
    expect(hasImageMetadata(webp(VP8, chunk("XMP ", text("<x/>"))), "image/webp")).toBe(true);
    const flags = (value: number) => chunk("VP8X", [value, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(hasImageMetadata(webp(flags(0x08), VP8), "image/webp")).toBe(true);
    expect(hasImageMetadata(webp(flags(0x04), VP8), "image/webp")).toBe(true);
    expect(hasImageMetadata(webp(flags(0x10), VP8), "image/webp")).toBe(false); // alpha only
  });

  it("treats a file that cannot be walked as carrying metadata", () => {
    expect(hasImageMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00]), "image/jpeg")).toBe(
      true,
    );
    const noScan = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2]);
    expect(hasImageMetadata(noScan, "image/jpeg")).toBe(true);
    const truncated = webp(VP8).slice(0, -3);
    expect(hasImageMetadata(truncated, "image/webp")).toBe(true);
  });
});

describe("fitWithin", () => {
  it("keeps a small image and scales a large one to the long edge", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("never returns a zero side", () => {
    expect(fitWithin(10_000, 3, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

describe("schemas", () => {
  it("trims captions and turns empty ones into null", () => {
    expect(updateTripPhotoSchema.parse({ caption: "  Hội An lanterns " })).toEqual({
      caption: "Hội An lanterns",
    });
    expect(updateTripPhotoSchema.parse({ caption: "   " })).toEqual({ caption: null });
    expect(updateTripPhotoSchema.parse({ caption: null })).toEqual({ caption: null });
    expect(updateTripPhotoSchema.safeParse({ caption: "x".repeat(81) }).success).toBe(false);
    expect(updateTripPhotoSchema.safeParse({ caption: "ok", extra: 1 }).success).toBe(false);
  });

  it("accepts a unique list of up to ten ids", () => {
    expect(reorderTripPhotosSchema.parse({ photoIds: ["a", "b"] })).toEqual({
      photoIds: ["a", "b"],
    });
    expect(reorderTripPhotosSchema.safeParse({ photoIds: [] }).success).toBe(false);
    expect(reorderTripPhotosSchema.safeParse({ photoIds: ["a", "a"] }).success).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, index) => `p${index}`);
    expect(reorderTripPhotosSchema.safeParse({ photoIds: eleven }).success).toBe(false);
  });

  it("reads the measured size from query strings and bounds it", () => {
    expect(photoDimensionsSchema.parse({ width: "1600", height: "1200" })).toEqual({
      width: 1600,
      height: 1200,
    });
    for (const bad of [
      { width: "0", height: "10" },
      { width: "5000", height: "10" },
      { width: "1.5", height: "10" },
      { width: "abc", height: "10" },
      { height: "10" },
    ]) {
      expect(photoDimensionsSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("PHOTO_ERRORS", () => {
  it("keeps each code equal to its key and the statuses from the plan", () => {
    for (const [key, error] of Object.entries(PHOTO_ERRORS)) expect(error.code).toBe(key);
    expect(PHOTO_ERRORS.PHOTO_UNSUPPORTED_TYPE.status).toBe(415);
    expect(PHOTO_ERRORS.PHOTO_STORAGE_FULL.status).toBe(503);
    expect(PHOTO_ERRORS.PHOTO_LIMIT_REACHED.message).toBe("This trip already has 10 photos.");
  });
});
