import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  forecastWindow,
  mapOpenMeteoDaily,
  weatherKindOf,
} from "@/modules/planning/domain/weather";

describe("weather", () => {
  it("maps WMO codes to a kind", () => {
    expect([0, 1, 2, 3, 45, 53, 63, 81, 73, 95, 99].map(weatherKindOf)).toEqual([
      "clear",
      "partly",
      "partly",
      "cloudy",
      "fog",
      "drizzle",
      "rain",
      "rain",
      "snow",
      "storm",
      "storm",
    ]);
  });

  it("adds calendar days across months", () => {
    expect(addCalendarDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addCalendarDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("finds the trip days inside the 16-day forecast", () => {
    const today = "2027-05-01";
    expect(forecastWindow("2027-05-03", "2027-05-05", today)).toEqual({
      kind: "range",
      start: "2027-05-03",
      end: "2027-05-05",
    });
    // Already started: from today. Runs past day 16: cut at 2027-05-16.
    expect(forecastWindow("2027-04-28", "2027-05-30", today)).toEqual({
      kind: "range",
      start: today,
      end: "2027-05-16",
    });
    expect(forecastWindow("2027-04-20", "2027-04-30", today)).toEqual({ kind: "past" });
    expect(forecastWindow("2027-06-01", "2027-06-03", today)).toEqual({
      kind: "too-early",
      availableFrom: "2027-05-17",
    });
  });

  it("counts the 16 days from the UTC date, which Open-Meteo uses", () => {
    // 03:00 in Vietnam on 2 May is still 1 May in UTC: the last forecast day is 16 May.
    expect(forecastWindow("2027-05-10", "2027-05-20", "2027-05-02", "2027-05-01")).toEqual({
      kind: "range",
      start: "2027-05-10",
      end: "2027-05-16",
    });
    expect(forecastWindow("2027-05-17", "2027-05-18", "2027-05-02", "2027-05-01")).toEqual({
      kind: "too-early",
      availableFrom: "2027-05-02",
    });
  });

  it("reads the daily forecast and drops broken rows", () => {
    expect(
      mapOpenMeteoDaily({
        daily: {
          time: ["2027-05-01", "2027-05-02", "bad"],
          weather_code: [61, 0, 1],
          temperature_2m_max: [24.6, 27.2, 20],
          temperature_2m_min: [16.4, 18, 10],
          precipitation_probability_max: [85, null, 5],
        },
      }),
    ).toEqual([
      { date: "2027-05-01", kind: "rain", max: 25, min: 16, rainChance: 85 },
      { date: "2027-05-02", kind: "clear", max: 27, min: 18, rainChance: null },
    ]);
    expect(mapOpenMeteoDaily(null)).toEqual([]);
    expect(mapOpenMeteoDaily({ daily: { time: "x" } })).toEqual([]);
  });
});
