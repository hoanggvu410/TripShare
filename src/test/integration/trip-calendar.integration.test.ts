import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in calendar integration test.");
  }),
}));

import { GET as calendarRoute } from "@/app/api/v1/trips/[tripId]/calendar/route";
import { GET as itineraryTextRoute } from "@/app/api/v1/trips/[tripId]/itinerary-text/route";
import { GET as offlineRoute } from "@/app/api/v1/trips/[tripId]/offline/route";
import { TripRole } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { parseOfflineItinerary } from "@/modules/planning/domain/offline-itinerary";
import { prisma } from "@/shared/db";

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Chuyến đi 2 ngày: ngày 1 có một điểm 09:30 và một điểm không giờ. */
async function fixture() {
  const [owner, outsider] = await Promise.all([person("Owner"), person("Outsider")]);
  const trip = await prisma.trip.create({
    data: {
      name: "Đà Lạt cuối tuần",
      destination: "Đà Lạt",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: new Date("2026-12-21T00:00:00.000Z"),
      createdBy: owner.id,
      members: { create: [{ userId: owner.id, role: TripRole.OWNER }] },
      yjsDocument: {
        create: { docState: Buffer.from(encodePlanDocument({ schemaVersion: 1, days: [] })) },
      },
    },
  });
  const [lake, cafe] = await Promise.all(
    [
      { name: "Hồ Xuân Hương", address: "Trung tâm" },
      { name: "Quán cà phê", address: null },
    ].map((place) =>
      prisma.place.create({
        data: { ...place, tripId: trip.id, latitude: 11.94, longitude: 108.44, addedBy: owner.id },
      }),
    ),
  );
  const day = await prisma.itinerary.create({
    data: { tripId: trip.id, date: new Date("2026-12-20T00:00:00.000Z"), dayIndex: 1 },
  });
  await prisma.itinerary.create({
    data: { tripId: trip.id, date: new Date("2026-12-21T00:00:00.000Z"), dayIndex: 2 },
  });
  await prisma.itineraryItem.createMany({
    data: [
      {
        itineraryId: day.id,
        placeId: lake.id,
        order: 0,
        startTime: new Date("1970-01-01T09:30:00.000Z"),
      },
      { itineraryId: day.id, placeId: cafe.id, order: 1 },
    ],
  });
  return { owner, outsider, trip };
}

/** Gọi GET calendar với tư cách một người dùng. */
async function download(userId: string, tripId: string, lang = "vi") {
  authMock.mockResolvedValue({ user: { id: userId } });
  return calendarRoute(
    new Request(`http://localhost/api/v1/trips/${tripId}/calendar?lang=${lang}`),
    { params: Promise.resolve({ tripId }) },
  );
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("Trip calendar export", () => {
  it("downloads the itinerary as an .ics file for a member", async () => {
    const { owner, trip } = await fixture();
    const response = await download(owner.id, trip.id);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="da-lat-cuoi-tuan.ics"',
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const lines = (await response.text()).replace(/\r\n /g, "").split("\r\n");
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(3);
    expect(lines).toContain("SUMMARY:Ngày 1 · Đà Lạt cuối tuần");
    expect(lines).toContain("SUMMARY:Ngày 2 · Đà Lạt cuối tuần");
    expect(lines).toContain("DTSTART:20261220T093000");
    expect(lines).toContain("LOCATION:Hồ Xuân Hương\\, Trung tâm");
    expect(lines.some((line) => line.includes("Cả ngày · Quán cà phê"))).toBe(true);
    expect(
      lines.some((line) => line.startsWith(`URL:`) && line.endsWith(`/trips/${trip.id}/plan`)),
    ).toBe(true);
  });

  it("uses English labels for lang=en and refuses a non-member", async () => {
    const { owner, outsider, trip } = await fixture();
    const english = await (await download(owner.id, trip.id, "en")).text();
    expect(english).toContain("SUMMARY:Day 1 · Đà Lạt cuối tuần");

    const refused = await download(outsider.id, trip.id);
    expect(refused.status).toBe(403);
  });

  it("gives the same itinerary as plain text to members only", async () => {
    const { owner, outsider, trip } = await fixture();
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const response = await itineraryTextRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/itinerary-text?lang=vi`),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const lines = (await response.text()).split("\n");
    expect(lines[0]).toBe("Đà Lạt cuối tuần · Đà Lạt");
    expect(lines).toContain("• 09:30 Hồ Xuân Hương (Trung tâm)");
    expect(lines).toContain("• Quán cà phê");
    expect(lines.some((line) => line.startsWith("Ngày 1 · 20"))).toBe(true);
    expect(lines.some((line) => line.startsWith("Ngày 2"))).toBe(false);
    expect(
      lines.some(
        (line) =>
          line.startsWith("Xem trên TripShare: ") && line.endsWith(`/trips/${trip.id}/plan`),
      ),
    ).toBe(true);

    authMock.mockResolvedValue({ user: { id: outsider.id } });
    const refused = await itineraryTextRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/itinerary-text`),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(refused.status).toBe(403);
  });

  // Plan 40 K4: the copy a person keeps on their device to read without a network.
  it("gives members an offline copy of the itinerary with no ids of other people", async () => {
    const { owner, outsider, trip } = await fixture();
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const response = await offlineRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/offline`),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(parseOfflineItinerary(body)).toEqual(body);
    expect(body).toMatchObject({
      tripId: trip.id,
      name: "Đà Lạt cuối tuần",
      destination: "Đà Lạt",
    });
    expect(
      body.days.map((day: { dayIndex: number; date: string }) => [day.dayIndex, day.date]),
    ).toEqual([
      [1, "2026-12-20"],
      [2, "2026-12-21"],
    ]);
    expect(
      body.days[0].stops.map((stop: { name: string; startTime: string | null }) => [
        stop.name,
        stop.startTime,
      ]),
    ).toEqual([
      ["Hồ Xuân Hương", "09:30"],
      ["Quán cà phê", null],
    ]);
    expect(JSON.stringify(body)).not.toContain(owner.id);

    authMock.mockResolvedValue({ user: { id: outsider.id } });
    const refused = await offlineRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/offline`),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(refused.status).toBe(403);
    authMock.mockResolvedValue(null);
    const anonymous = await offlineRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/offline`),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(anonymous.status).toBe(401);
  });
});
