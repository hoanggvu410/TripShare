import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/trips/[tripId]/bookings/route";
import {
  DELETE as deleteRoute,
  PATCH as patchRoute,
} from "@/app/api/v1/trips/[tripId]/bookings/[bookingId]/route";
import { TripRole } from "@/generated/prisma/client";
import type { BookingDto } from "@/modules/trips/domain/booking";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  // Itinerary items hold places with a restrictive key: remove them before the trips.
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Chuyến đi có chủ, hai thành viên và một người ngoài. */
async function fixture() {
  const [owner, member, second, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Second"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Phú Quốc",
      destination: "Phú Quốc",
      startDate: new Date("2027-05-01T00:00:00.000Z"),
      endDate: new Date("2027-05-03T00:00:00.000Z"),
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
          { userId: second.id, role: TripRole.MEMBER },
        ],
      },
    },
  });
  return { owner, member, second, outsider, trip };
}

/** Gọi một route với tư cách người dùng. */
function as(userId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
}

/** Tạo yêu cầu JSON cùng nguồn. */
function json(method: string, url: string, body?: unknown) {
  return new Request(`${origin}${url}`, {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("trip bookings (plan 41 L5)", () => {
  it("lets members add bookings that every member sees in time order; outsiders see nothing", async () => {
    const { owner, member, outsider, trip } = await fixture();
    const tripParams = { params: Promise.resolve({ tripId: trip.id }) };
    const base = `/api/v1/trips/${trip.id}/bookings`;

    as(member.id);
    const stay = await createRoute(
      json("POST", base, { kind: "stay", title: "Sea view hotel", startsAt: "2027-05-01T14:00" }),
      tripParams,
    );
    expect(stay.status).toBe(201);
    const flight = await createRoute(
      json("POST", base, {
        kind: "flight",
        title: "VN 1233",
        confirmationCode: "ABC123",
        startsAt: "2027-05-01T07:30",
        url: "https://example.com/ticket",
      }),
      tripParams,
    );
    expect(((await flight.json()) as BookingDto).createdBy).toBe(member.id);
    const unsafe = await createRoute(
      json("POST", base, { kind: "other", title: "x", url: "javascript:alert(1)" }),
      tripParams,
    );
    expect(unsafe.status).toBe(400);

    as(owner.id);
    const list = (await (await listRoute(json("GET", base), tripParams)).json()) as BookingDto[];
    expect(list.map((entry) => entry.title)).toEqual(["VN 1233", "Sea view hotel"]);
    expect(list[0].confirmationCode).toBe("ABC123");

    as(outsider.id);
    expect((await listRoute(json("GET", base), tripParams)).status).toBe(403);
    expect(
      (await createRoute(json("POST", base, { kind: "bus", title: "x" }), tripParams)).status,
    ).toBe(403);
  });

  it("lets only the author or the owner change or delete a booking", async () => {
    const { owner, member, second, trip } = await fixture();
    const tripParams = { params: Promise.resolve({ tripId: trip.id }) };
    const base = `/api/v1/trips/${trip.id}/bookings`;
    as(member.id);
    const booking = (await (
      await createRoute(
        json("POST", base, { kind: "train", title: "SE1", startsAt: "2027-05-01T19:00" }),
        tripParams,
      )
    ).json()) as BookingDto;
    const bookingParams = { params: Promise.resolve({ tripId: trip.id, bookingId: booking.id }) };
    const url = `${base}/${booking.id}`;

    as(second.id);
    const refused = await patchRoute(json("PATCH", url, { title: "SE3" }), bookingParams);
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
      "NOT_BOOKING_OWNER",
    );
    expect((await deleteRoute(json("DELETE", url), bookingParams)).status).toBe(403);

    as(member.id);
    // The end is checked against the start already saved.
    const backwards = await patchRoute(
      json("PATCH", url, { endsAt: "2027-05-01T08:00" }),
      bookingParams,
    );
    expect(backwards.status).toBe(400);
    const updated = await patchRoute(
      json("PATCH", url, { endsAt: "2027-05-02T05:30", notes: "Cabin 4" }),
      bookingParams,
    );
    expect((await updated.json()) as BookingDto).toMatchObject({
      endsAt: "2027-05-02T05:30",
      notes: "Cabin 4",
    });

    as(owner.id);
    expect((await deleteRoute(json("DELETE", url), bookingParams)).status).toBe(204);
    expect((await deleteRoute(json("DELETE", url), bookingParams)).status).toBe(404);
    expect(await prisma.tripBooking.count()).toBe(0);
  });
});
