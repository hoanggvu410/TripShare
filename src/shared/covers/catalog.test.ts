import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  COVER_GROUPS,
  COVER_KEYS,
  COVERS,
  coverImagePath,
  getCover,
  isCoverKey,
} from "@/shared/covers/catalog";

// Plan 26 C10 / A1 amendment: the user's 12 photos, in order.
const FROZEN_KEYS = [
  ["sea", "coastal-beach", "Coastal beach"],
  ["sea", "tropical-beach", "Tropical beach"],
  ["sea", "coral-sea", "Coral reef"],
  ["nature", "mountain-lake", "Mountain lake"],
  ["nature", "fuji-mountain", "Mount Fuji"],
  ["nature", "sunset-valley", "Sunset valley"],
  ["landmarks", "eiffel-tower", "Eiffel Tower"],
  ["landmarks", "opera-sydney", "Sydney Opera House"],
  ["landmarks", "great-wall", "Great Wall"],
  ["landmarks", "santorini", "Santorini"],
  ["culture", "hoian-lantern", "Hội An lanterns"],
  ["culture", "mountain-temple", "Mountain temple"],
] as const;

/** Plan 26 §3.1: 16:9 WebP files at two sizes with byte budgets. */
const FILE_SPECS = [
  { size: 800, width: 800, height: 450, maxBytes: 120 * 1024 },
  { size: 1600, width: 1600, height: 900, maxBytes: 250 * 1024 },
] as const;

interface WebpInfo {
  width: number;
  height: number;
  chunks: string[];
}

/** Minimal RIFF/WebP reader: canvas size and chunk list, enough to check dimensions and metadata. */
function readWebp(buffer: Buffer): WebpInfo {
  expect(buffer.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buffer.toString("ascii", 8, 12)).toBe("WEBP");
  const chunks: string[] = [];
  let width = 0;
  let height = 0;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4);
    const length = buffer.readUInt32LE(offset + 4);
    const data = offset + 8;
    chunks.push(type);
    if (type === "VP8X") {
      width = 1 + buffer.readUIntLE(data + 4, 3);
      height = 1 + buffer.readUIntLE(data + 7, 3);
    } else if (type === "VP8 " && width === 0) {
      width = buffer.readUInt16LE(data + 6) & 0x3fff;
      height = buffer.readUInt16LE(data + 8) & 0x3fff;
    } else if (type === "VP8L" && width === 0) {
      const bits = buffer.readUInt32LE(data + 1);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
    }
    offset = data + length + (length % 2);
  }
  return { width, height, chunks };
}

describe("M9-F5 cover catalog", () => {
  it("contains exactly the 12 frozen keys, labels and groups with unique keys", () => {
    expect(COVERS).toHaveLength(12);
    expect(new Set(COVER_KEYS).size).toBe(12);
    expect(COVERS.map((cover) => [cover.group, cover.key, cover.label])).toEqual(FROZEN_KEYS);
    expect(COVER_KEYS).toEqual(FROZEN_KEYS.map(([, key]) => key));
  });

  it("uses four labelled groups and assigns every cover to one of them", () => {
    expect(COVER_GROUPS).toEqual([
      { key: "sea", label: "Beaches & sea" },
      { key: "nature", label: "Mountains & nature" },
      { key: "landmarks", label: "Landmarks" },
      { key: "culture", label: "Culture" },
    ]);
    const groups = new Set<string>(COVER_GROUPS.map((group) => group.key));
    for (const cover of COVERS) expect(groups.has(cover.group)).toBe(true);
    for (const group of groups) {
      expect(COVERS.some((cover) => cover.group === group)).toBe(true);
    }
  });

  it("gives every cover a kebab-case key that fits the column and a short English alt", () => {
    for (const cover of COVERS) {
      expect(cover.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(cover.key.length).toBeLessThanOrEqual(64);
      expect(cover.alt.trim().length).toBeGreaterThan(0);
      expect(cover.alt.length).toBeLessThanOrEqual(120);
      expect(cover.alt).not.toBe(cover.label);
    }
  });

  it("recognizes only catalog keys", () => {
    expect(isCoverKey("tropical-beach")).toBe(true);
    expect(isCoverKey("hoian-lantern")).toBe(true);
    for (const value of ["", "Tropical-Beach", "tropical-beach ", "unknown", null, undefined, 1]) {
      expect(isCoverKey(value)).toBe(false);
    }
    // Keys from the void 26-key list are no longer covers.
    for (const value of ["beach-tropical", "old-town", "ha-long-bay", "temple"]) {
      expect(isCoverKey(value)).toBe(false);
    }
    expect(getCover("santorini")).toMatchObject({ key: "santorini", label: "Santorini" });
    expect(getCover("removed-cover")).toBeNull();
    expect(getCover(null)).toBeNull();
  });

  it("builds the static WebP path for both sizes", () => {
    expect(coverImagePath("tropical-beach", 800)).toBe("/covers/tropical-beach-800.webp");
    expect(coverImagePath("hoian-lantern", 1600)).toBe("/covers/hoian-lantern-1600.webp");
  });

  it("ships a 16:9 WebP within budget and without metadata for every key and size", () => {
    for (const key of COVER_KEYS) {
      for (const { size, width, height, maxBytes } of FILE_SPECS) {
        const file = path.join(process.cwd(), "public", coverImagePath(key, size));
        expect(statSync(file).size, `${key}-${size}`).toBeLessThanOrEqual(maxBytes);
        const info = readWebp(readFileSync(file));
        expect([info.width, info.height], `${key}-${size}`).toEqual([width, height]);
        for (const chunk of ["EXIF", "XMP ", "ICCP"]) {
          expect(info.chunks, `${key}-${size} has ${chunk}`).not.toContain(chunk);
        }
      }
    }
  });
});
