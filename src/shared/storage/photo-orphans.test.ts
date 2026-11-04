import { describe, expect, it, vi } from "vitest";

import { findOrphans, listAllPhotoBlobs } from "../../../scripts/photo-orphans.mjs";

const NOW = new Date("2026-11-05T12:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe("findOrphans", () => {
  it("returns blobs without a row, oldest first", () => {
    const orphans = findOrphans(
      [
        { pathname: "trips/a/1-x.webp", uploadedAt: minutesAgo(300) },
        { pathname: "trips/a/2-y.webp", uploadedAt: minutesAgo(900) },
        { pathname: "trips/a/3-z.webp", uploadedAt: minutesAgo(100) },
      ],
      ["trips/a/1-x.webp"],
      { now: NOW },
    );

    expect(orphans.map((blob) => blob.pathname)).toEqual(["trips/a/2-y.webp", "trips/a/3-z.webp"]);
  });

  it("skips files inside the grace period, which may still be inserting their row", () => {
    const blobs = [
      { pathname: "trips/a/new.webp", uploadedAt: minutesAgo(5) },
      { pathname: "trips/a/edge.webp", uploadedAt: minutesAgo(15) },
      { pathname: "trips/a/old.webp", uploadedAt: minutesAgo(16) },
    ];

    expect(findOrphans(blobs, [], { now: NOW }).map((blob) => blob.pathname)).toEqual([
      "trips/a/old.webp",
      "trips/a/edge.webp",
    ]);
    expect(findOrphans(blobs, [], { now: NOW, graceMinutes: 60 })).toEqual([]);
  });

  it("never touches anything outside the photo prefix", () => {
    expect(
      findOrphans([{ pathname: "avatars/a.webp", uploadedAt: minutesAgo(999) }], [], { now: NOW }),
    ).toEqual([]);
  });

  it("accepts ISO strings for the upload time", () => {
    const orphans = findOrphans(
      [{ pathname: "trips/a/s.webp", uploadedAt: minutesAgo(60).toISOString() }],
      new Set<string>(),
      { now: NOW },
    );
    expect(orphans).toHaveLength(1);
  });
});

describe("listAllPhotoBlobs", () => {
  it("follows the cursor until the last page", async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ blobs: [{ pathname: "trips/1" }], hasMore: true, cursor: "c1" })
      .mockResolvedValueOnce({ blobs: [{ pathname: "trips/2" }], hasMore: false });

    const blobs = await listAllPhotoBlobs(list);

    expect(blobs.map((blob) => blob.pathname)).toEqual(["trips/1", "trips/2"]);
    expect(list).toHaveBeenNthCalledWith(1, { prefix: "trips/", cursor: undefined, limit: 1000 });
    expect(list).toHaveBeenNthCalledWith(2, { prefix: "trips/", cursor: "c1", limit: 1000 });
  });
});
