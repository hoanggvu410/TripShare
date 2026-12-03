"use client";

import * as React from "react";

import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

/** A trip as the panel needs it: what `GET /api/v1/trips` returns, reduced. */
export interface AssistantPickerTrip {
  id: string;
  name: string;
  destination: string;
  role: "OWNER" | "MEMBER";
  planMode: "EDIT" | "VIEW";
}

export interface AssistantTripPickerProps {
  /** null while loading; an empty list hides the picker. */
  trips: AssistantPickerTrip[] | null;
  loadFailed: boolean;
  value: string;
  onChange: (tripId: string) => void;
  disabled?: boolean;
  className?: string;
}

/** "No trip" or one of the user's trips: the one the assistant may read (plan 32 C-D3, C-D16). */
/** Ô chọn chuyến đi để hỏi trợ lý. */
export function AssistantTripPicker({
  trips,
  loadFailed,
  value,
  onChange,
  disabled,
  className,
}: AssistantTripPickerProps) {
  const t = useMessages(assistantMessages).picker;
  const selectId = React.useId();
  const noteId = React.useId();

  if (loadFailed) {
    return (
      <p className={cn("text-[0.8125rem] text-muted-foreground", className)}>{t.loadFailed}</p>
    );
  }
  if (!trips || trips.length === 0) return null;

  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <label htmlFor={selectId} className="shrink-0 text-[0.8125rem] font-bold">
          {t.trip}
        </label>
        {/* Ô chọn chuyến đi */}
        <select
          id={selectId}
          value={value}
          disabled={disabled}
          aria-describedby={value ? noteId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className="block min-h-9 min-w-0 flex-1 rounded-control border-[1.5px] border-border bg-surface px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{t.noTrip}</option>
          {trips.map((trip) => (
            <option key={trip.id} value={trip.id}>
              {trip.name} · {trip.destination}
            </option>
          ))}
        </select>
      </div>
      {value ? (
        <p id={noteId} className="mt-1 text-[0.6875rem] leading-4 text-muted-foreground">
          {t.note}
        </p>
      ) : null}
    </div>
  );
}
