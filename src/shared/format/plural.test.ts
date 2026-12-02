import { describe, expect, it } from "vitest";

import { plural } from "@/shared/format/plural";

describe("plural", () => {
  it("uses the singular only for exactly one", () => {
    expect(plural(1, "place")).toBe("1 place");
    expect(plural(2, "place")).toBe("2 places");
    expect(plural(0, "expense")).toBe("0 expenses");
  });

  it("accepts an irregular plural", () => {
    expect(plural(1, "person", "people")).toBe("1 person");
    expect(plural(3, "person", "people")).toBe("3 people");
  });
});

describe("plural in Vietnamese", () => {
  it("never changes the noun", () => {
    expect(plural(1, "địa điểm", undefined, "vi")).toBe("1 địa điểm");
    expect(plural(2, "địa điểm", undefined, "vi")).toBe("2 địa điểm");
  });
});
