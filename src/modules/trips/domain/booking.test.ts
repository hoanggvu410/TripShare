import { describe, expect, it } from "vitest";

import {
  createBookingSchema,
  sortBookings,
  updateBookingSchema,
  type BookingDto,
} from "@/modules/trips/domain/booking";

// Tạo đặt chỗ mẫu.
function booking(overrides: Partial<BookingDto>): BookingDto {
  return {
    id: "b1",
    kind: "flight",
    title: "VN 213",
    confirmationCode: null,
    startsAt: null,
    endsAt: null,
    address: null,
    url: null,
    notes: null,
    createdBy: "u1",
    createdAt: "2026-12-22T00:00:00.000Z",
    ...overrides,
  };
}

describe("booking schemas", () => {
  it("accepts a full booking and turns blank text into null", () => {
    const parsed = createBookingSchema.parse({
      kind: "stay",
      title: "  Sea view hotel ",
      confirmationCode: " ",
      startsAt: "2027-05-01T14:00",
      endsAt: "2027-05-03T12:00",
      url: "https://example.com/booking/1",
    });
    expect(parsed).toMatchObject({ title: "Sea view hotel", confirmationCode: null });
  });

  it("refuses an end before the start, a bad time and a non-web link", () => {
    const base = { kind: "flight", title: "VN 213" };
    expect(
      createBookingSchema.safeParse({
        ...base,
        startsAt: "2027-05-02T08:00",
        endsAt: "2027-05-01T08:00",
      }).success,
    ).toBe(false);
    expect(createBookingSchema.safeParse({ ...base, startsAt: "2027-05-02 08:00" }).success).toBe(
      false,
    );
    expect(createBookingSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(createBookingSchema.safeParse({ ...base, kind: "boat" }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it("needs at least one field to update", () => {
    expect(updateBookingSchema.safeParse({}).success).toBe(false);
    expect(updateBookingSchema.safeParse({ notes: null }).success).toBe(true);
  });
});

describe("sortBookings", () => {
  it("puts timed bookings first, earliest first, then the rest by when they were added", () => {
    const sorted = sortBookings([
      booking({ id: "a", createdAt: "2026-12-22T02:00:00.000Z" }),
      booking({ id: "b", startsAt: "2027-05-03T09:00" }),
      booking({ id: "c", createdAt: "2026-12-22T01:00:00.000Z" }),
      booking({ id: "d", startsAt: "2027-05-01T07:30" }),
    ]);
    expect(sorted.map((entry) => entry.id)).toEqual(["d", "b", "c", "a"]);
  });
});
