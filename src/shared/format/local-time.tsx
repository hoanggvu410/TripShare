"use client";

import { useSyncExternalStore } from "react";

import { formatInstant, type InstantFormat } from "@/shared/format/date";

const subscribe = () => () => {};
const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
// Server HTML and the hydration pass use UTC; React then re-renders with the viewer's zone, so
// the markup never mismatches during hydration.
const serverTimeZone = () => "UTC";

export interface LocalTimeProps {
  value: string;
  format?: InstantFormat;
  className?: string;
}

/** Renders a timestamp in the viewer's time zone (UI-01 D3). */
export function LocalTime({ value, format = "date", className }: LocalTimeProps) {
  const timeZone = useSyncExternalStore(subscribe, viewerTimeZone, serverTimeZone);
  return (
    <time dateTime={value} className={className}>
      {formatInstant(value, format, timeZone)}
    </time>
  );
}
