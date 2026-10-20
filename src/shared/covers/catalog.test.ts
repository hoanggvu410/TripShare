import { describe, expect, it } from "vitest";

import {
  COVER_GROUPS,
  COVER_KEYS,
  COVERS,
  coverImagePath,
  getCover,
  isCoverKey,
} from "@/shared/covers/catalog";

// Plan 26 §3.1 (C9): the frozen key list, in order.
const FROZEN_KEYS = [
  ["beach-island", "beach-tropical", "Tropical beach"],
  ["beach-island", "island-aerial", "Island from above"],
  ["beach-island", "ocean-sunset", "Ocean sunset"],
  ["beach-island", "coastal-cliffs", "Coastal cliffs"],
  ["mountains", "mountain-landscape", "Mountain landscape"],
  ["mountains", "mountain-snow", "Snowy peaks"],
  ["mountains", "rice-terraces", "Rice terraces"],
  ["mountains", "misty-highlands", "Misty highlands"],
  ["mountains", "mountain-road", "Mountain road"],
  ["water", "lake-reflection", "Lake reflection"],
  ["water", "river-valley", "River valley"],
  ["water", "waterfall", "Waterfall"],
  ["nature", "forest-path", "Forest path"],
  ["nature", "desert-dunes", "Desert dunes"],
  ["nature", "countryside-fields", "Countryside fields"],
  ["nature", "flower-garden", "Flower garden"],
  ["nature", "camping-stars", "Camping under the stars"],
  ["city", "city-night", "City at night"],
  ["city", "city-street", "City street"],
  ["city", "old-town", "Old town"],
  ["city", "city-bridge", "City bridge"],
  ["culture", "temple", "Temple"],
  ["culture", "street-food", "Street food"],
  ["culture", "lantern-street", "Lantern street"],
  ["culture", "hoi-an", "Hội An"],
  ["culture", "ha-long-bay", "Hạ Long Bay"],
] as const;

describe("M9-F5 cover catalog", () => {
  it("contains exactly the 26 frozen keys, labels and groups with unique keys", () => {
    expect(COVERS).toHaveLength(26);
    expect(new Set(COVER_KEYS).size).toBe(26);
    expect(COVERS.map((cover) => [cover.group, cover.key, cover.label])).toEqual(FROZEN_KEYS);
    expect(COVER_KEYS).toEqual(FROZEN_KEYS.map(([, key]) => key));
  });

  it("uses six labelled groups and assigns every cover to one of them", () => {
    expect(COVER_GROUPS).toEqual([
      { key: "beach-island", label: "Beaches & islands" },
      { key: "mountains", label: "Mountains & highlands" },
      { key: "water", label: "Lakes, rivers & waterfalls" },
      { key: "nature", label: "More nature" },
      { key: "city", label: "Cities" },
      { key: "culture", label: "Culture & food" },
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
    expect(isCoverKey("beach-tropical")).toBe(true);
    expect(isCoverKey("ha-long-bay")).toBe(true);
    for (const value of ["", "Beach-Tropical", "beach-tropical ", "unknown", null, undefined, 1]) {
      expect(isCoverKey(value)).toBe(false);
    }
    expect(getCover("old-town")).toMatchObject({ key: "old-town", label: "Old town" });
    expect(getCover("removed-cover")).toBeNull();
    expect(getCover(null)).toBeNull();
  });

  it("builds the static WebP path for both sizes", () => {
    expect(coverImagePath("beach-tropical", 800)).toBe("/covers/beach-tropical-800.webp");
    expect(coverImagePath("ha-long-bay", 1600)).toBe("/covers/ha-long-bay-1600.webp");
  });
});
