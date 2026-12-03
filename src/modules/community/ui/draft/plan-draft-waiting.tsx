"use client";

import * as React from "react";
import { Check, LoaderCircle } from "lucide-react";

import type { PlanDraftProgress } from "@/modules/community/domain/plan-draft";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

/** What the server has reported so far (plan 36 G4); empty until the first event. */
export interface PlanDraftWaitingProgress {
  destination?: boolean;
  /** Places the AI proposed, once it has answered. */
  stops?: number;
  checked?: number;
}

/** Folds one stream event into the progress shown on the waiting screen. */
/** Cập nhật tiến độ theo sự kiện nhận được. */
export function nextProgress(
  current: PlanDraftWaitingProgress,
  event: PlanDraftProgress,
): PlanDraftWaitingProgress {
  switch (event.type) {
    case "destination":
      return { ...current, destination: true };
    case "ai":
      return { ...current, destination: true, stops: event.stops, checked: 0 };
    case "places":
      return { destination: true, stops: event.total, checked: event.checked };
  }
}

export interface PlanDraftWaitingProps {
  destination: string;
  days: number;
  progress?: PlanDraftWaitingProgress;
  onCancel: () => void;
}

type StepState = "done" | "current" | "next";

interface Step {
  label: string;
  state: StepState;
}

/** Danh sách các bước đang chờ. */
function steps(
  destination: string,
  progress: PlanDraftWaitingProgress,
  t: (typeof draftMessages)["en"]["waiting"],
): Step[] {
  const aiDone = progress.stops !== undefined;
  const placesDone =
    aiDone && progress.checked !== undefined && progress.checked >= (progress.stops ?? 0);
  const places =
    aiDone && progress.stops
      ? t.checkingCount({ checked: progress.checked ?? 0, total: progress.stops })
      : t.checking;
  return [
    { label: t.finding(destination), state: progress.destination ? "done" : "current" },
    {
      label: t.asking,
      state: aiDone ? "done" : progress.destination ? "current" : "next",
    },
    { label: places, state: placesDone ? "done" : aiDone ? "current" : "next" },
  ];
}

/**
 * Skeleton day boards while the draft is generated; Cancel aborts the request. Plan 36 G4: the
 * three steps (destination, AI, map checks) follow the server's progress events.
 */
/** Màn hình chờ AI lập lịch trình. */
export function PlanDraftWaiting({
  destination,
  days,
  progress = {},
  onCancel,
}: PlanDraftWaitingProps) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => headingRef.current?.focus(), []);
  const messages = draftMessages[useLocale()];
  const t = messages.waiting;
  const list = steps(destination, progress, t);
  const current = list.find((step) => step.state === "current") ?? list[list.length - 1]!;

  return (
    /* Màn hình chờ AI */
    <section aria-labelledby="plan-draft-waiting-heading" className="pb-16">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p
            role="status"
            className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"
          >
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin motion-reduce:animate-none"
            />
            {current.label}
          </p>
          <h1
            id="plan-draft-waiting-heading"
            ref={headingRef}
            tabIndex={-1}
            className="mt-2 wrap-break-word font-display text-4xl font-extrabold leading-none tracking-[-0.03em] outline-none sm:text-5xl"
          >
            {t.heading({ days: messages.days(days), destination })}
          </h1>
          <ol aria-label={t.progress} className="mt-4 grid gap-1.5 text-sm">
            {list.map((step) => (
              <li
                key={step.label.split(":")[0]}
                aria-current={step.state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2",
                  step.state === "next" ? "text-muted-foreground" : "text-foreground",
                  step.state === "current" && "font-semibold",
                )}
              >
                {step.state === "done" ? (
                  <Check aria-hidden="true" className="size-4 shrink-0 text-stamp" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      step.state === "current" ? "bg-stamp" : "bg-border-strong",
                    )}
                  />
                )}
                <span>
                  {step.label}
                  {step.state === "done" ? <span className="sr-only">{t.done}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 max-w-[60ch] text-secondary-foreground">{t.usually}</p>
        </div>
        {/* Nút Hủy */}
        <Button type="button" variant="secondary" size="lg" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>

      <div
        aria-hidden="true"
        className="mt-10 grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]"
      >
        <ol className="space-y-4">
          {Array.from({ length: Math.min(days, 3) }, (_, day) => (
            <li key={day} className="rounded-card-lg bg-board p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 min-w-10 items-center justify-center rounded-control bg-board-raised px-2 font-condensed text-xl font-extrabold text-board-accent">
                  {day + 1}
                </span>
                <span className="h-5 w-28 rounded-control bg-board-raised" />
              </div>
              <div className="mt-5 space-y-2">
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="h-16 animate-pulse rounded-card bg-board-raised motion-reduce:animate-none"
                    style={{ animationDelay: `${row * 150}ms` }}
                  />
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="h-72 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none sm:h-80 xl:h-96" />
      </div>
    </section>
  );
}
