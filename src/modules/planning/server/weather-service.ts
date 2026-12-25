import "server-only";

import {
  forecastWindow,
  mapOpenMeteoDaily,
  type TripWeatherDto,
} from "@/modules/planning/domain/weather";
import { foldText } from "@/modules/planning/server/destination-suggest";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { calendarDateInZone } from "@/shared/format/date";
import { prisma } from "@/shared/db";
import { logUnexpectedError } from "@/shared/http/log";

// Plan 41 L-D4: Open-Meteo needs no key. Forecasts are cached for an hour, place lookups a day.
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_REVALIDATE_SECONDS = 60 * 60;
const GEOCODING_REVALIDATE_SECONDS = 24 * 60 * 60;
const UPSTREAM_TIMEOUT_MS = 5_000;
const TRIP_TIME_ZONE = "Asia/Ho_Chi_Minh";

interface Coordinates {
  latitude: number;
  longitude: number;
  label: string;
}

/** Gọi một API của Open-Meteo có giới hạn thời gian; lỗi thì trả null. */
async function fetchJson(url: string, revalidate: number): Promise<unknown> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      next: { revalidate },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/** Tìm tọa độ của điểm đến bằng geocoding của Open-Meteo (thử cả tên có dấu và không dấu). */
async function geocodeDestination(destination: string): Promise<Coordinates | null> {
  const name = destination.split(",")[0].trim();
  if (!name) return null;
  for (const query of [...new Set([name, foldText(name)])]) {
    const url = `${GEOCODING_URL}?${new URLSearchParams({ name: query, count: "1", format: "json" })}`;
    const body = (await fetchJson(url, GEOCODING_REVALIDATE_SECONDS)) as {
      results?: Array<{ latitude?: unknown; longitude?: unknown; name?: unknown }>;
    } | null;
    const first = body?.results?.[0];
    if (first && typeof first.latitude === "number" && typeof first.longitude === "number") {
      return {
        latitude: first.latitude,
        longitude: first.longitude,
        label: typeof first.name === "string" ? first.name : name,
      };
    }
  }
  return null;
}

/** Lấy tọa độ cho dự báo: địa điểm đã lưu đầu tiên, không có thì tìm theo tên điểm đến. */
async function tripCoordinates(tripId: string, destination: string): Promise<Coordinates | null> {
  const place = await prisma.place.findFirst({
    where: { tripId, archivedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { latitude: true, longitude: true },
  });
  if (place) return { ...place, label: destination };
  return geocodeDestination(destination);
}

/** Plan 41 L2: dự báo thời tiết cho các ngày của chuyến đi trong 16 ngày tới (chỉ thành viên). */
export async function getTripWeather(
  userId: string,
  tripId: string,
  now: Date = new Date(),
): Promise<TripWeatherDto> {
  const trip = await prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    return transaction.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { destination: true, startDate: true, endDate: true },
    });
  });
  const window = forecastWindow(
    serializeCalendarDate(trip.startDate),
    serializeCalendarDate(trip.endDate),
    calendarDateInZone(now, TRIP_TIME_ZONE),
    calendarDateInZone(now, "UTC"),
  );
  if (window.kind === "past") return { status: "past" };
  if (window.kind === "too-early")
    return { status: "too-early", availableFrom: window.availableFrom };

  const coordinates = await tripCoordinates(tripId, trip.destination);
  if (!coordinates) return { status: "unavailable" };
  const url = `${FORECAST_URL}?${new URLSearchParams({
    latitude: coordinates.latitude.toFixed(3),
    longitude: coordinates.longitude.toFixed(3),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    start_date: window.start,
    end_date: window.end,
  })}`;
  const days = mapOpenMeteoDaily(await fetchJson(url, FORECAST_REVALIDATE_SECONDS));
  if (!days.length) {
    logUnexpectedError(new Error("Open-Meteo returned no forecast days"), {
      route: "weather",
    });
    return { status: "unavailable" };
  }
  return { status: "ok", place: coordinates.label, days };
}
