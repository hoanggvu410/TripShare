import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MAX_SOURCE_BYTES,
  PreparePhotoError,
  preparePhoto,
} from "@/modules/trips/ui/photos/prepare-photo";

const MB = 1_000_000;

interface Encoded {
  type: string;
  quality: number;
}

let encodes: Encoded[];
let calls: string[];
let toBlobResults: Array<{ type: string; size: number } | null>;
const bitmap = { width: 4000, height: 3000, close: vi.fn() };
let context: {
  fillStyle: string;
  fillRect: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
};

function file(size = 3 * MB) {
  return new File([new Uint8Array(Math.min(size, 10))], "photo.jpg", {
    type: "image/jpeg",
  }) as File & {
    size: number;
  };
}

/** Only the size matters: the 25 MB check happens before the file is read. */
const bigFile = (size: number) => ({ size }) as unknown as File;

beforeEach(() => {
  encodes = [];
  calls = [];
  toBlobResults = [{ type: "image/webp", size: 300_000 }];
  bitmap.width = 4000;
  bitmap.height = 3000;
  bitmap.close.mockClear();
  context = {
    fillStyle: "",
    fillRect: vi.fn(() => calls.push("fillRect")),
    drawImage: vi.fn(() => calls.push("drawImage")),
  };
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => bitmap),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => context as unknown as RenderingContext,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    callback: BlobCallback,
    type?: string,
    quality?: unknown,
  ) {
    encodes.push({ type: type ?? "", quality: Number(quality) });
    const next = toBlobResults.shift() ?? toBlobResults.at(-1) ?? null;
    callback(next ? new Blob([new Uint8Array(next.size)], { type: next.type }) : null);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("preparePhoto", () => {
  it("scales a large photo to 1600 px on the long edge and encodes WebP", async () => {
    const prepared = await preparePhoto(file());

    expect(prepared).toMatchObject({ width: 1600, height: 1200, contentType: "image/webp" });
    expect(prepared.blob.type).toBe("image/webp");
    expect(encodes).toEqual([{ type: "image/webp", quality: 0.82 }]);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200);
  });

  it("reads the picture with its orientation applied and releases it afterwards", async () => {
    await preparePhoto(file());

    expect(vi.mocked(createImageBitmap).mock.calls[0]?.[1]).toEqual({
      imageOrientation: "from-image",
    });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it("keeps a small photo at its size and paints a white sheet under it", async () => {
    bitmap.width = 800;
    bitmap.height = 600;

    const prepared = await preparePhoto(file());

    expect(prepared).toMatchObject({ width: 800, height: 600 });
    expect(context.fillStyle).toBe("#ffffff");
    expect(calls).toEqual(["fillRect", "drawImage"]);
  });

  it("falls back to JPEG when the browser cannot encode WebP", async () => {
    toBlobResults = [
      { type: "image/png", size: 500_000 },
      { type: "image/jpeg", size: 400_000 },
    ];

    const prepared = await preparePhoto(file());

    expect(prepared.contentType).toBe("image/jpeg");
    expect(encodes).toEqual([
      { type: "image/webp", quality: 0.82 },
      { type: "image/jpeg", quality: 0.85 },
    ]);
  });

  it("tries a lower quality once when the first result is over 1.5 MB", async () => {
    toBlobResults = [
      { type: "image/webp", size: 1.6 * MB },
      { type: "image/webp", size: 1.2 * MB },
    ];

    const prepared = await preparePhoto(file());

    expect(prepared.blob.size).toBe(1.2 * MB);
    expect(encodes).toEqual([
      { type: "image/webp", quality: 0.82 },
      { type: "image/webp", quality: 0.7 },
    ]);
  });

  it("gives up with too_big when it is still over 1.5 MB", async () => {
    toBlobResults = [
      { type: "image/webp", size: 1.8 * MB },
      { type: "image/webp", size: 1.7 * MB },
    ];

    await expect(preparePhoto(file())).rejects.toMatchObject({ code: "too_big" });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it("refuses an original over 25 MB without decoding it", async () => {
    await expect(preparePhoto(bigFile(MAX_SOURCE_BYTES + 1))).rejects.toMatchObject({
      code: "unsupported",
    });
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("says the format is unsupported when the browser cannot decode the file", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => Promise.reject(new Error("bad"))),
    );

    const error = await preparePhoto(file()).catch((cause) => cause);

    expect(error).toBeInstanceOf(PreparePhotoError);
    expect(error.code).toBe("unsupported");
    expect(error.message).toBe("This photo format isn't supported here. Try a JPEG or PNG.");
  });

  it("is unsupported when no canvas context or no encoder is available", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(preparePhoto(file())).rejects.toMatchObject({ code: "unsupported" });
    expect(bitmap.close).toHaveBeenCalledTimes(1);

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => context as unknown as RenderingContext,
    );
    toBlobResults = [null];
    await expect(preparePhoto(file())).rejects.toMatchObject({ code: "unsupported" });
  });
});
