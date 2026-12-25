/** Plan 41 L2: weather forecast for the days of a trip (Open-Meteo, no key). Pure helpers. */

/** Open-Meteo gives at most 16 forecast days, today included. */
export const WEATHER_FORECAST_DAYS = 16;

export const WEATHER_KINDS = [
  "clear",
  "partly",
  "cloudy",
  "fog",
  "drizzle",
  "rain",
  "snow",
  "storm",
] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

export interface WeatherDayDto {
  date: string;
  kind: WeatherKind;
  /** °C, rounded. */
  max: number;
  min: number;
  /** Highest chance of rain that day, 0–100, or null when unknown. */
  rainChance: number | null;
}

export type TripWeatherDto =
  | { status: "ok"; place: string; days: WeatherDayDto[] }
  /** The trip starts after the forecast window; `availableFrom` is the first day it shows. */
  | { status: "too-early"; availableFrom: string }
  | { status: "past" }
  | { status: "unavailable" };

/** Đổi mã thời tiết WMO của Open-Meteo thành một loại thời tiết. */
export function weatherKindOf(code: number): WeatherKind {
  if (code === 0 || code === 1) return code === 0 ? "clear" : "partly";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

/** Cộng một số ngày vào ngày lịch YYYY-MM-DD. */
export function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export type ForecastWindow =
  | { kind: "range"; start: string; end: string }
  | { kind: "too-early"; availableFrom: string }
  | { kind: "past" };

/** Tìm các ngày của chuyến đi nằm trong khoảng dự báo (hôm nay + 15 ngày). */
export function forecastWindow(
  startDate: string,
  endDate: string,
  today: string,
  /** Open-Meteo counts its 16 days from the UTC date, which is yesterday in Vietnam until 07:00. */
  utcToday: string = today,
): ForecastWindow {
  const lastForecastDay = addCalendarDays(utcToday, WEATHER_FORECAST_DAYS - 1);
  if (endDate < today) return { kind: "past" };
  if (startDate > lastForecastDay) {
    return {
      kind: "too-early",
      availableFrom: addCalendarDays(startDate, -(WEATHER_FORECAST_DAYS - 1)),
    };
  }
  return {
    kind: "range",
    start: startDate < today ? today : startDate,
    end: endDate > lastForecastDay ? lastForecastDay : endDate,
  };
}

interface OpenMeteoDaily {
  time?: unknown;
  weather_code?: unknown;
  temperature_2m_max?: unknown;
  temperature_2m_min?: unknown;
  precipitation_probability_max?: unknown;
}

/** Đọc phần `daily` của phản hồi Open-Meteo; dữ liệu hỏng thì trả mảng rỗng. */
export function mapOpenMeteoDaily(body: unknown): WeatherDayDto[] {
  const daily = (body as { daily?: OpenMeteoDaily } | null)?.daily;
  if (!daily || !Array.isArray(daily.time)) return [];
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const codes = list(daily.weather_code);
  const highs = list(daily.temperature_2m_max);
  const lows = list(daily.temperature_2m_min);
  const rain = list(daily.precipitation_probability_max);
  const days: WeatherDayDto[] = [];
  daily.time.forEach((date, index) => {
    const code = codes[index];
    const max = highs[index];
    const min = lows[index];
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof code !== "number" ||
      typeof max !== "number" ||
      typeof min !== "number"
    )
      return;
    const chance = rain[index];
    days.push({
      date,
      kind: weatherKindOf(code),
      max: Math.round(max),
      min: Math.round(min),
      rainChance:
        typeof chance === "number" ? Math.max(0, Math.min(100, Math.round(chance))) : null,
    });
  });
  return days;
}
