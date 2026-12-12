import { describe, expect, it } from "vitest";

import { asciiFileName } from "@/shared/format/file-name";

describe("asciiFileName", () => {
  it("drops Vietnamese marks and anything not ASCII", () => {
    expect(asciiFileName("Đà Lạt cuối tuần!", "csv")).toBe("da-lat-cuoi-tuan.csv");
    expect(asciiFileName("東京", "ics")).toBe("trip.ics");
    expect(asciiFileName("x".repeat(100), "csv")).toBe(`${"x".repeat(60)}.csv`);
    expect(asciiFileName("", "csv", "expenses")).toBe("expenses.csv");
  });
});
