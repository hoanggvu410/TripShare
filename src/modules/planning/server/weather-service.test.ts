// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, requirePlanAccess } = vi.hoisted(() => {
  const client = {
    $transaction: vi.fn(),
    trip: { findUniqueOrThrow: vi.fn() },
    place: { findFirst: vi.fn() },
  };
  client.$transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(client));
  return { prisma: client, requirePlanAccess: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/modules/planning/server/plan-access", () => ({ requirePlanAccess }));

import { getTripWeather } from "@/modules/planning/server/weather-service";

const NOW = new Date("2027-05-01T03:00:00Z");
const forecast = {
  daily: {
    time: ["2027-05-02"],
    weather_code: [3],
    temperature_2m_max: [22],
    temperature_2m_min: [15],
    precipitation_probability_max: [40],
  },
};

// Đặt ngày đi của chuyến thử.
function trip(start: string, end: string, destination = "Đà Lạt") {
  prisma.trip.findUniqueOrThrow.mockResolvedValue({
    destination,
    startDate: new Date(`${start}T00:00:00Z`),
    endDate: new Date(`${end}T00:00:00Z`),
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  prisma.place.findFirst.mockResolvedValue(null);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("getTripWeather", () => {
  it("checks access, then uses the first saved place", async () => {
    trip("2027-05-02", "2027-05-02");
    prisma.place.findFirst.mockResolvedValue({ latitude: 11.94, longitude: 108.45 });
    fetchMock.mockResolvedValue(new Response(JSON.stringify(forecast)));
    expect(await getTripWeather("u1", "t1", NOW)).toEqual({
      status: "ok",
      place: "Đà Lạt",
      days: [{ date: "2027-05-02", kind: "cloudy", max: 22, min: 15, rainChance: 40 }],
    });
    expect(requirePlanAccess).toHaveBeenCalledWith(prisma, "u1", "t1");
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.hostname).toBe("api.open-meteo.com");
    expect(url.searchParams.get("latitude")).toBe("11.940");
    expect(url.searchParams.get("start_date")).toBe("2027-05-02");
  });

  it("geocodes the destination when no place is saved, folding accents on a miss", async () => {
    trip("2027-05-02", "2027-05-02", "Đà Lạt, Lâm Đồng");
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] })))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ results: [{ latitude: 11.9, longitude: 108.4, name: "Da Lat" }] }),
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(forecast)));
    const result = await getTripWeather("u1", "t1", NOW);
    expect(result).toMatchObject({ status: "ok", place: "Da Lat" });
    expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.get("name")).toBe("Đà Lạt");
    expect(new URL(fetchMock.mock.calls[1][0] as string).searchParams.get("name")).toBe("da lat");
  });

  it("does not call out for past or far-off trips", async () => {
    trip("2027-04-01", "2027-04-03");
    expect(await getTripWeather("u1", "t1", NOW)).toEqual({ status: "past" });
    trip("2027-07-01", "2027-07-03");
    expect(await getTripWeather("u1", "t1", NOW)).toEqual({
      status: "too-early",
      availableFrom: "2027-06-16",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports unavailable when the provider fails", async () => {
    trip("2027-05-02", "2027-05-02");
    prisma.place.findFirst.mockResolvedValue({ latitude: 1, longitude: 2 });
    fetchMock.mockRejectedValue(new TypeError("down"));
    expect(await getTripWeather("u1", "t1", NOW)).toEqual({ status: "unavailable" });
  });
});
