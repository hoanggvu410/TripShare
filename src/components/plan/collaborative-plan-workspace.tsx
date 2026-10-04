"use client";

import { useState } from "react";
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

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { PlaceDto } from "@/domain/plan/dto";
import type { PlanDocumentSnapshot } from "@/domain/plan/yjs-document";
import {
  addPlanItem,
  movePlanItem,
  removePlanItem,
  setPlanDayNotes,
  setPlanItemNotes,
  setPlanItemStartTime,
} from "@/domain/plan/yjs-mutations";

export function CollaborativePlanWorkspace({
  document,
  snapshot,
  places,
  canWrite,
}: {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
  places: PlaceDto[];
  canWrite: boolean;
}) {
  const [placeSelection, setPlaceSelection] = useState<Record<string, string>>({});
  const placeById = new Map(places.map((place) => [place.id, place]));

  return (
    <section aria-label="Collaborative itinerary" className="mt-7 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Itinerary</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Changes appear for collaborators in real time. Use the movement buttons or drag an item.
          </p>
        </div>
        <Badge variant={canWrite ? "primary" : "neutral"}>
          {canWrite ? "Collaborative editing" : "View only"}
        </Badge>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {snapshot.days.map((day, dayIndex) => (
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
                <p className="text-sm text-muted-foreground">{day.date}</p>
              </div>
              <Badge variant="outline">{day.items.length} places</Badge>
            </div>
            <label className="mt-4 block text-sm font-semibold" htmlFor={`day-notes-${day.id}`}>
              Day notes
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
                      className="rounded-control border border-border bg-surface-muted p-3"
                    >
                      <div className="flex flex-wrap items-start gap-2">
                        <GripVertical className="mt-1 size-4 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">{place?.name ?? "Removed place"}</p>
                          <p className="text-xs text-muted-foreground">
                            {place
                              ? (place.category ?? place.address ?? "Saved place")
                              : "This place was removed from the Trip."}
                          </p>
                        </div>
                        {canWrite ? (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Remove ${place?.name ?? "removed place"} from Day ${day.dayIndex}`}
                            onClick={() => removePlanItem(document, item.id)}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                      {canWrite ? (
                        <div className="mt-2 flex flex-wrap gap-1" aria-label="Move itinerary item">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={itemIndex === 0}
                            aria-label="Move earlier"
                            onClick={() => movePlanItem(document, item.id, day.id, itemIndex - 1)}
                          >
                            <ArrowUp aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={itemIndex === day.items.length - 1}
                            aria-label="Move later"
                            onClick={() => movePlanItem(document, item.id, day.id, itemIndex + 1)}
                          >
                            <ArrowDown aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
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
                            size="icon-sm"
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
                      <div className="mt-3 grid gap-2 sm:grid-cols-[8rem_1fr]">
                        <label className="text-xs font-semibold" htmlFor={`time-${item.id}`}>
                          Start time
                          <Input
                            id={`time-${item.id}`}
                            type="time"
                            defaultValue={item.startTime ?? ""}
                            disabled={!canWrite}
                            onBlur={(event) =>
                              setPlanItemStartTime(document, item.id, event.target.value || null)
                            }
                            className="mt-1"
                          />
                        </label>
                        <label className="text-xs font-semibold" htmlFor={`notes-${item.id}`}>
                          Item notes
                          <Input
                            key={`${item.id}-${item.notes ?? ""}`}
                            id={`notes-${item.id}`}
                            defaultValue={item.notes ?? ""}
                            disabled={!canWrite}
                            maxLength={2000}
                            onBlur={(event) =>
                              setPlanItemNotes(document, item.id, event.target.value)
                            }
                            className="mt-1"
                          />
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-4 rounded-control border border-dashed border-border p-4 text-sm text-muted-foreground">
                No places scheduled for this day.
              </p>
            )}

            {canWrite ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <label className="sr-only" htmlFor={`select-place-${day.id}`}>
                  Choose an active place for Day {day.dayIndex}
                </label>
                <select
                  id={`select-place-${day.id}`}
                  value={placeSelection[day.id] ?? ""}
                  onChange={(event) =>
                    setPlaceSelection((current) => ({ ...current, [day.id]: event.target.value }))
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
        ))}
      </div>
    </section>
  );
}
