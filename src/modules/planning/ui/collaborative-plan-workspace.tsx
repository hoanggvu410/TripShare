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
import { Card } from "@/shared/ui/card";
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
          <label className="block text-lg font-bold tracking-tight" htmlFor="trip-notes">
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
            className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      ) : snapshot.notes ? (
        <section aria-labelledby="trip-notes-heading">
          <h2 id="trip-notes-heading" className="text-lg font-bold tracking-tight">
            Trip notes
          </h2>
          <p className="mt-1 whitespace-pre-line text-sm leading-6">{snapshot.notes}</p>
        </section>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Trip days</h2>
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
              className={`min-h-11 shrink-0 rounded-control border px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectedDay?.id === day.id ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface hover:bg-surface-muted"}`}
            >
              <span className="block font-bold">
                Day {day.dayIndex} · {formatCalendarDate(day.date, { year: false })}
              </span>
              <span className="block text-xs text-muted-foreground">
                {plural(day.items.length, "place")}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-card border border-dashed border-border bg-surface-muted p-5 text-sm text-muted-foreground">
          No days yet. Check the trip dates.
        </p>
      )}
      <div>
        {snapshot.days
          .filter((day) => day.id === selectedDay?.id)
          .map((day) => {
            const dayIndex = snapshot.days.findIndex((candidate) => candidate.id === day.id);
            return (
              <Card
                key={day.id}
                className="min-w-0"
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
                    <h3 className="text-lg font-bold">Day {day.dayIndex}</h3>
                    <p className="text-sm text-muted-foreground">{formatCalendarDate(day.date)}</p>
                  </div>
                  <Badge variant="outline">{plural(day.items.length, "place")}</Badge>
                </div>
                <label className="mt-4 block text-sm font-semibold" htmlFor={`day-notes-${day.id}`}>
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
                  className="mt-1 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />

                {day.items.length ? (
                  <ol className="mt-4 space-y-3">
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
                          className="rounded-control border border-border bg-surface-muted p-3 transition-colors hover:border-primary/40"
                        >
                          <div className="flex flex-wrap items-start gap-2">
                            {canWrite ? (
                              <span
                                className="flex size-11 shrink-0 items-center justify-center rounded-control text-muted-foreground"
                                title="Drag to reorder on desktop"
                              >
                                <GripVertical className="size-5" aria-hidden />
                              </span>
                            ) : null}
                            <div className="min-w-0 flex-1">
                              {item.startTime ? (
                                <time className="mb-1 block text-xs font-bold text-primary">
                                  {item.startTime}
                                </time>
                              ) : null}
                              {place ? (
                                <button
                                  type="button"
                                  onClick={() => onPlaceSelect(place.id)}
                                  className="text-left font-semibold text-foreground underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {place.name}
                                </button>
                              ) : (
                                <p className="font-semibold">Deleted place</p>
                              )}
                              <p className="text-xs text-muted-foreground">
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
                                  className="mt-2 w-full resize-y rounded-control border border-transparent bg-transparent px-2 py-1 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground hover:border-border focus-visible:border-border focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring"
                                />
                              ) : item.notes ? (
                                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-foreground">
                                  {item.notes}
                                </p>
                              ) : null}
                            </div>
                            {canWrite ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                aria-label={`Remove ${place?.name ?? "deleted place"} from day ${day.dayIndex}`}
                                onClick={() => removePlanItem(document, item.id)}
                              >
                                <Trash2 aria-hidden />
                              </Button>
                            ) : null}
                          </div>
                          <details className="group mt-2 border-t border-border pt-1">
                            <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
                              <label className="text-xs font-semibold" htmlFor={`time-${item.id}`}>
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
                                  className="mt-1"
                                />
                              </label>
                            </div>
                          </details>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="mt-4 rounded-control border border-dashed border-border p-4 text-sm text-muted-foreground">
                    No places yet
                  </p>
                )}

                {canWrite ? (
                  <div className="mt-4 flex flex-wrap gap-2">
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
                      className="min-w-0 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                      size="sm"
                      disabled={!placeSelection[day.id] || !placeById.has(placeSelection[day.id])}
                      onClick={() =>
                        addPlanItem(document, day.id, placeSelection[day.id], day.items.length)
                      }
                    >
                      <Plus aria-hidden /> Add to day
                    </Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
      </div>
    </section>
  );
}
