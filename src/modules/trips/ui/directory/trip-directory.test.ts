import { describe, expect, it } from "vitest";

import { formatTripDates } from "@/modules/trips/ui/directory/trip-directory";

describe("formatTripDates", () => {
  it("keeps same-month dates compact", () => {
    expect(formatTripDates("2027-03-24", "2027-03-26")).toBe("24–26 Mar 2027");
  });

  it("includes both years when a trip crosses New Year", () => {
    expect(formatTripDates("2027-12-31", "2028-01-02")).toBe("31 Dec 2027 – 2 Jan 2028");
  });
});
