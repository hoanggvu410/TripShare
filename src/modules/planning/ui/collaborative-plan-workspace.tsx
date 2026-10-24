"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import type * as Y from "yjs";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { formatCalendarDate } from "@/shared/format/date";
import { plural } from "@/shared/format/plural";
import { Input } from "@/shared/ui/input";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import type { PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";
import {
  addPlanItem,
  movePlanItem,
  removePlanItem,
  PLAN_NOTES_MAX_LENGTH,
  setPlanDayNotes,
  setPlanItemNotes,
  setPlanItemStartTime,
  setPlanNotes,
} from "@/modules/planning/domain/yjs-mutations";

/** Ghost icon buttons sit on the dark departure board. */
const boardIconButton =
  "text-board-foreground hover:bg-board-raised focus-visible:ring-board-accent disabled:opacity-40";

export function CollaborativePlanWorkspace({
  document,
  snapshot,
  places,
  canWrite,
  onPlaceSelect,
  onRouteChange,
}: {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
  places: PlaceDto[];
  canWrite: boolean;
  onPlaceSelect: (placeId: string) => void;
  onRouteChange: (placeIds: string[]) => void;
}) {
  const [placeSelection, setPlaceSelection] = useState<Record<string, string>>({});
  const [selectedDayId, setSelectedDayId] = useState<string>();
  const placeById = new Map(places.map((place) => [place.id, place]));
  const selectedDay = snapshot.days.find((day) => day.id === selectedDayId) ?? snapshot.days[0];

  useEffect(() => {
    onRouteChange(selectedDay?.items.map((item) => item.placeId) ?? []);
  }, [onRouteChange, selectedDay]);

  return (
    <section aria-label="Collaborative plan" className="mt-5 space-y-4">
      {canWrite ? (
        <div>
          <label className="block text-sm font-semibold" htmlFor="trip-notes">
            Trip notes
          </label>
          <textarea
            key={snapshot.notes ?? ""}
            id="trip-notes"
            defaultValue={snapshot.notes ?? ""}
            rows={3}
            maxLength={PLAN_NOTES_MAX_LENGTH}
            placeholder="Tips for the whole trip"
            onBlur={(event) => setPlanNotes(document, event.target.value)}
            className="mt-1.5 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          />
        </div>
      ) : snapshot.notes ? (
        <section aria-labelledby="trip-notes-heading">
          <h2 id="trip-notes-heading" className="text-sm font-semibold">
            Trip notes
          </h2>
          <p className="mt-1 whitespace-pre-line text-[0.9375rem] leading-6">{snapshot.notes}</p>
        </section>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]">
            Trip days
          </h2>
        </div>
        <Badge variant={canWrite ? "primary" : "neutral"}>
          {canWrite ? "Collaborative editing" : "View only"}
        </Badge>
      </div>
      {snapshot.days.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a day">
          {snapshot.days.map((day) => (
            <button
              key={day.id}
              type="button"
              aria-pressed={selectedDay?.id === day.id}
              onClick={() => setSelectedDayId(day.id)}
              className={`min-h-14 shrink-0 rounded-control px-4 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${selectedDay?.id === day.id ? "bg-foreground text-background" : "bg-surface shadow-[inset_0_0_0_1px_var(--border)] hover:shadow-[inset_0_0_0_1px_var(--border-strong)]"}`}
            >
              <span className="block font-condensed text-lg font-extrabold leading-tight">
                Day {day.dayIndex}
              </span>
              <span
                className={`block text-xs ${selectedDay?.id === day.id ? "text-background/75" : "text-muted-foreground"}`}
              >
                {formatCalendarDate(day.date, { year: false })} ·{" "}
                <span>{plural(day.items.length, "place")}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-card border-2 border-dashed border-border bg-surface-muted p-5 text-sm text-muted-foreground">
          No days yet. Check the trip dates.
        </p>
      )}
      <div>
        {snapshot.days
          .filter((day) => day.id === selectedDay?.id)
          .map((day) => {
            const dayIndex = snapshot.days.findIndex((candidate) => candidate.id === day.id);
            return (
              <div
                key={day.id}
                className="min-w-0 rounded-card-lg bg-board p-5 text-board-foreground shadow-card sm:p-6"
                onDragOver={canWrite ? (event) => event.preventDefault() : undefined}
                onDrop={
                  canWrite
                    ? (event) => {
                        event.preventDefault();
                        const itemId = event.dataTransfer.getData("text/plain");
                        if (itemId) movePlanItem(document, itemId, day.id, day.items.length);
                      }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[1.875rem]">
                      Day {day.dayIndex}
                    </h3>
                    <p className="text-sm text-board-muted">{formatCalendarDate(day.date)}</p>
                  </div>
                  <span className="text-sm text-board-muted">
                    {plural(day.items.length, "place")}
                  </span>
                </div>
                <label
                  className="mt-4 block text-sm font-semibold text-board-muted"
                  htmlFor={`day-notes-${day.id}`}
                >
                  Notes for this day
                </label>
                <textarea
                  key={`${day.id}-${day.notes ?? ""}`}
                  id={`day-notes-${day.id}`}
                  defaultValue={day.notes ?? ""}
                  disabled={!canWrite}
                  rows={2}
                  maxLength={2000}
                  onBlur={(event) => setPlanDayNotes(document, day.id, event.target.value)}
                  className="mt-1.5 w-full rounded-[0.75rem] bg-board-raised px-3.5 py-2.5 text-sm text-board-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] outline-none placeholder:text-board-muted focus-visible:ring-2 focus-visible:ring-board-accent disabled:opacity-60"
                />

                {day.items.length ? (
                  <ol className="mt-3">
                    {day.items.map((item, itemIndex) => {
                      const place = placeById.get(item.placeId);
                      return (
                        <li
                          key={item.id}
                          draggable={canWrite}
                          onDragStart={
                            canWrite
                              ? (event) => event.dataTransfer.setData("text/plain", item.id)
                              : undefined
                          }
                          onDragOver={canWrite ? (event) => event.preventDefault() : undefined}
                          onDrop={
                            canWrite
                              ? (event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  const movingId = event.dataTransfer.getData("text/plain");
                                  if (movingId) movePlanItem(document, movingId, day.id, itemIndex);
                                }
                              : undefined
                          }
                          className="py-3.5 shadow-[0_1px_0_rgb(255_255_255/0.12)] last:shadow-none"
                        >
                          <div className="flex flex-wrap items-start gap-2">
                            {canWrite ? (
                              <span
                                className="flex size-11 shrink-0 cursor-grab items-center justify-center rounded-control text-board-muted"
                                title="Drag to reorder on desktop"
                              >
                                <GripVertical className="size-5" aria-hidden />
                              </span>
                            ) : null}
                            <div className="min-w-0 flex-1">
                              {item.startTime ? (
                                <time className="mb-0.5 block font-condensed text-base font-extrabold text-board-accent">
                                  {item.startTime}
                                </time>
                              ) : null}
                              {place ? (
                                <button
                                  type="button"
                                  onClick={() => onPlaceSelect(place.id)}
                                  className="text-left font-condensed text-2xl font-extrabold leading-tight text-board-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-board-accent"
                                >
                                  {place.name}
                                </button>
                              ) : (
                                <p className="font-condensed text-2xl font-extrabold leading-tight text-board-muted">
                                  Deleted place
                                </p>
                              )}
                              <p className="text-[0.8125rem] text-board-muted">
                                {place
                                  ? (place.category ?? place.address ?? "Saved place")
                                  : "Removed from the trip"}
                              </p>
                              {canWrite ? (
                                <textarea
                                  key={`${item.id}-${item.notes ?? ""}`}
                                  id={`notes-${item.id}`}
                                  aria-label={`Note for ${place?.name ?? "this place"}`}
                                  defaultValue={item.notes ?? ""}
                                  placeholder="Add a note"
                                  rows={
                                    item.notes ? Math.min(4, item.notes.split("\n").length + 1) : 1
                                  }
                                  maxLength={2000}
                                  onBlur={(event) =>
                                    setPlanItemNotes(document, item.id, event.target.value)
                                  }
                                  className="mt-1.5 w-full resize-y rounded-control border border-transparent bg-transparent px-2 py-1 text-sm leading-6 text-board-foreground outline-none placeholder:text-board-muted hover:border-white/20 focus-visible:border-white/20 focus-visible:bg-board-raised focus-visible:ring-2 focus-visible:ring-board-accent"
                                />
                              ) : item.notes ? (
                                <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-board-foreground">
                                  {item.notes}
                                </p>
                              ) : null}
                            </div>
                            {canWrite ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className={boardIconButton}
                                aria-label={`Remove ${place?.name ?? "deleted place"} from day ${day.dayIndex}`}
                                onClick={() => removePlanItem(document, item.id)}
                              >
                                <Trash2 aria-hidden />
                              </Button>
                            ) : null}
                          </div>
                          <details className="group mt-1 sm:pl-13">
                            <summary className="flex min-h-11 w-fit cursor-pointer items-center text-[0.8125rem] font-semibold text-board-chip-foreground outline-none focus-visible:ring-2 focus-visible:ring-board-accent">
                              {canWrite ? "Reorder and edit" : "View time"}
                            </summary>
                            {canWrite ? (
                              <div
                                className="mt-2 flex flex-wrap gap-1"
                                aria-label="Move place in plan"
                              >
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className={boardIconButton}
                                  disabled={itemIndex === 0}
                                  aria-label="Move up"
                                  onClick={() =>
                                    movePlanItem(document, item.id, day.id, itemIndex - 1)
                                  }
                                >
                                  <ArrowUp aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className={boardIconButton}
                                  disabled={itemIndex === day.items.length - 1}
                                  aria-label="Move down"
                                  onClick={() =>
                                    movePlanItem(document, item.id, day.id, itemIndex + 1)
                                  }
                                >
                                  <ArrowDown aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className={boardIconButton}
                                  disabled={dayIndex === 0}
                                  aria-label="Move to previous day"
                                  onClick={() =>
                                    movePlanItem(
                                      document,
                                      item.id,
                                      snapshot.days[dayIndex - 1].id,
                                      snapshot.days[dayIndex - 1].items.length,
                                    )
                                  }
                                >
                                  <ArrowLeft aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className={boardIconButton}
                                  disabled={dayIndex === snapshot.days.length - 1}
                                  aria-label="Move to next day"
                                  onClick={() =>
                                    movePlanItem(
                                      document,
                                      item.id,
                                      snapshot.days[dayIndex + 1].id,
                                      snapshot.days[dayIndex + 1].items.length,
                                    )
                                  }
                                >
                                  <ArrowRight aria-hidden />
                                </Button>
                              </div>
                            ) : null}
                            <div className="mt-3 grid gap-2 sm:grid-cols-[8rem]">
                              <label
                                className="text-xs font-semibold text-board-muted"
                                htmlFor={`time-${item.id}`}
                              >
                                Start time
                                <Input
                                  id={`time-${item.id}`}
                                  type="time"
                                  defaultValue={item.startTime ?? ""}
                                  disabled={!canWrite}
                                  onBlur={(event) =>
                                    setPlanItemStartTime(
                                      document,
                                      item.id,
                                      event.target.value || null,
                                    )
                                  }
                                  className="mt-1 h-11 border-transparent bg-board-raised text-board-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] scheme-dark"
                                />
                              </label>
                            </div>
                          </details>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <div className="mt-4 rounded-card border-2 border-dashed border-white/20 p-5">
                    <p className="font-condensed text-2xl font-extrabold">No places yet</p>
                    {canWrite ? (
                      <p className="mt-1 text-sm text-board-muted">
                        Pick a saved place below, or add a new one.
                      </p>
                    ) : null}
                  </div>
                )}

                {canWrite ? (
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <label className="sr-only" htmlFor={`select-place-${day.id}`}>
                      Choose a place for day {day.dayIndex}
                    </label>
                    <select
                      id={`select-place-${day.id}`}
                      value={placeSelection[day.id] ?? ""}
                      onChange={(event) =>
                        setPlaceSelection((current) => ({
                          ...current,
                          [day.id]: event.target.value,
                        }))
                      }
                      className="h-12 min-w-0 flex-1 rounded-[0.75rem] bg-surface px-3.5 text-[0.9375rem] font-medium text-foreground outline-none focus-visible:ring-4 focus-visible:ring-board-accent/50"
                    >
                      <option value="">Choose a saved place</option>
                      {places.map((place) => (
                        <option key={place.id} value={place.id}>
                          {place.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      className="min-h-12"
                      disabled={!placeSelection[day.id] || !placeById.has(placeSelection[day.id])}
                      onClick={() =>
                        addPlanItem(document, day.id, placeSelection[day.id], day.items.length)
                      }
                    >
                      <Plus aria-hidden /> Add to day
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
      </div>
    </section>
  );
}
