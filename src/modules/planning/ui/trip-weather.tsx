"use client";

import * as React from "react";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Sun,
  type LucideIcon,
} from "lucide-react";

import type { TripWeatherDto, WeatherKind } from "@/modules/planning/domain/weather";
import { planningMessages } from "@/modules/planning/ui/messages";
import { Card } from "@/shared/ui/card";
import { formatDate } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";

const KIND_ICONS: Record<WeatherKind, LucideIcon> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};

export interface TripWeatherProps {
  tripId: string;
  destination: string;
  startDate: string;
  endDate: string;
}

/** Plan 41 L2: thẻ dự báo thời tiết cho các ngày của chuyến đi; chuyến đã qua thì ẩn. */
export function TripWeather({ tripId, destination, startDate, endDate }: TripWeatherProps) {
  const locale = useLocale();
  const t = planningMessages[locale].weather;
  const [weather, setWeather] = React.useState<TripWeatherDto | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    // The browser keeps this answer for ten minutes. The route ignores `for`; it only gives edited
    // dates or a new destination their own cache entry.
    const query = new URLSearchParams({ for: `${startDate}/${endDate}/${destination}` });
    // Gọi API GET /api/v1/trips/[tripId]/weather: lấy dự báo thời tiết.
    fetch(`/api/v1/trips/${tripId}/weather?${query}`, { signal: controller.signal })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as TripWeatherDto)
          : { status: "unavailable" as const },
      )
      .then(setWeather)
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name !== "AbortError")
          setWeather({ status: "unavailable" });
      });
    return () => controller.abort();
  }, [tripId, destination, startDate, endDate]);

  if (weather?.status === "past") return null;

  return (
    <Card className="mt-6">
      {/* Khối dự báo thời tiết */}
      <section aria-labelledby="trip-weather-heading" aria-busy={weather === null}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="trip-weather-heading"
            className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
          >
            {t.heading}
          </h2>
          {weather?.status === "ok" ? (
            <p className="text-sm text-muted-foreground">{t.near(weather.place)}</p>
          ) : null}
        </div>
        {weather === null ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {t.loading}
          </p>
        ) : weather.status === "too-early" ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t.tooEarly(formatDate(locale, weather.availableFrom))}
          </p>
        ) : weather.status === "unavailable" ? (
          <p className="mt-3 text-sm text-muted-foreground">{t.unavailable}</p>
        ) : weather.status === "ok" ? (
          <>
            <ul className="mt-4 flex gap-3 overflow-x-auto pb-2">
              {weather.days.map((day) => {
                const Icon = KIND_ICONS[day.kind];
                const date = formatDate(locale, day.date, { year: false });
                return (
                  <li
                    key={day.date}
                    className="flex min-w-[6.5rem] flex-col items-center gap-1 rounded-control bg-surface-muted px-3 py-3 text-center"
                    aria-label={t.day(date, t.kinds[day.kind], day.max, day.min)}
                  >
                    <span
                      aria-hidden="true"
                      className="text-xs font-semibold text-muted-foreground"
                    >
                      {date}
                    </span>
                    <Icon aria-hidden="true" className="size-7 text-primary" />
                    <span aria-hidden="true" className="text-xs">
                      {t.kinds[day.kind]}
                    </span>
                    <span aria-hidden="true" className="font-condensed text-lg font-extrabold">
                      {day.max}° <span className="text-muted-foreground">{day.min}°</span>
                    </span>
                    {day.rainChance !== null ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Droplets aria-hidden="true" className="size-3.5" />
                        {t.rain(day.rainChance)}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {t.source}
              </a>
            </p>
          </>
        ) : null}
      </section>
    </Card>
  );
}
