"use client";

import { useId, useState } from "react";

import { formatPlanTimeInput, parsePlanTime } from "@/modules/planning/domain/plan-time";
import { cn } from "@/shared/utils";

export const PLAN_TIME_HINT = "24-hour. Leave empty for no time.";
export const PLAN_TIME_ERROR = "Use 24-hour time, like 07:30 or 19:00.";

/** Shared look of text fields on the dark departure board. */
export const boardFieldClass =
  "w-full rounded-[0.75rem] bg-board-raised px-3.5 text-[0.9375rem] text-board-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] outline-none transition-shadow placeholder:text-board-muted hover:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.34)] focus-visible:ring-2 focus-visible:ring-board-accent aria-invalid:shadow-[inset_0_0_0_2px_var(--accent-coral)]";

/**
 * Plan 38 §4.2: a 24-hour start time typed as text (`type="time"` can show AM/PM). A ":" is added
 * as digits are typed, so a phone number pad is enough. The error shows once the text looks
 * finished (four digits) or the field is left.
 */
export function PlanTimeField({
  id,
  value,
  onValueChange,
  inputRef,
  label = "Time",
}: {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  label?: string;
}) {
  const messageId = useId();
  const [left, setLeft] = useState(false);
  const parsed = parsePlanTime(value);
  const showError = !parsed.ok && (left || value.replace(/\D/g, "").length >= 4);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-board-muted">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder="HH:MM"
        maxLength={5}
        value={value}
        aria-invalid={showError || undefined}
        aria-describedby={messageId}
        onChange={(event) => {
          setLeft(false);
          onValueChange(formatPlanTimeInput(event.target.value));
        }}
        onBlur={() => {
          setLeft(true);
          // Show what will be saved: `7` becomes `07:00`.
          if (parsed.ok && parsed.time) onValueChange(parsed.time);
        }}
        className={cn(
          boardFieldClass,
          "mt-1.5 h-12 font-condensed text-lg font-extrabold tabular-nums tracking-[0.04em]",
        )}
      />
      <p
        id={messageId}
        aria-live="polite"
        className={cn("mt-1.5 text-xs", showError ? "font-semibold text-crab" : "text-board-muted")}
      >
        {showError ? PLAN_TIME_ERROR : PLAN_TIME_HINT}
      </p>
    </div>
  );
}
