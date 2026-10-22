import { describe, expect, it } from "vitest";

import {
  FALLBACK_DESTINATIONS,
  mergeDestinationSuggestions,
} from "@/modules/community/domain/destinations";

describe("Explore destination suggestions", () => {
  it("uses the fallback list when nothing is published", () => {
    expect(mergeDestinationSuggestions([])).toEqual([...FALLBACK_DESTINATIONS]);
  });

  it("puts popular destinations first, tops up, and drops case-insensitive duplicates", () => {
    expect(mergeDestinationSuggestions(["Kyoto, Japan", " hội an ", ""])).toEqual([
      "Kyoto, Japan",
      "hội an",
      "Đà Nẵng",
      "Tokyo",
    ]);
  });

  it("caps the list", () => {
    expect(mergeDestinationSuggestions(["A", "B", "C", "D", "E"])).toEqual(["A", "B", "C", "D"]);
  });
});
