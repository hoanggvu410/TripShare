"use client";

import { GripVertical, Pencil, Plus, Trash2 } from "lucide-react";

import type { PlanItem } from "@/modules/collaboration/domain/yjs-document";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import type { PlanItemEditorFocus } from "@/modules/planning/ui/plan-item-editor";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

/** Ghost buttons on the dark departure board. */
const boardButton =
  "text-board-foreground hover:bg-board-raised focus-visible:ring-board-accent focus-visible:ring-offset-board";

/** Id of a stop's Edit button; focus returns there when its Edit form closes. */
/** Tạo id cho nút Sửa của điểm dừng. */
export const planItemEditButtonId = (itemId: string) => `plan-item-edit-${itemId}`;

/**
 * Plan 38 §4.2: one stop in view mode. Everyone sees the time, place and note; editors also get
 * the drag handle (pointer devices), the time as a shortcut into Edit, Edit and Remove. The
 * read-only preview (plan 36 G3) renders the same row, so nothing jumps once realtime connects.
 */
/** Một dòng điểm dừng trong ngày. */
export function PlanItemRow({
  item,
  place,
  dayIndex,
  canWrite,
  onPlaceSelect,
  onEdit,
  onRemove,
}: {
  item: PlanItem;
  place: PlaceDto | undefined;
  dayIndex: number;
  canWrite: boolean;
  onPlaceSelect: (placeId: string) => void;
  onEdit?: (focus: PlanItemEditorFocus) => void;
  onRemove?: () => void;
}) {
  const t = useMessages(planningMessages).row;
  const name = place?.name ?? t.deletedPlace;
  const editable = canWrite && Boolean(onEdit);

  return (
    <div className="flex items-start gap-2">
      {editable ? (
        <span
          className="hidden size-11 shrink-0 cursor-grab items-center justify-center rounded-control text-board-muted pointer-fine:flex"
          title={t.dragToReorder}
        >
          <GripVertical className="size-5" aria-hidden />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        {editable ? (
          <div className="flex min-h-11 items-center justify-between gap-2">
            {item.startTime ? (
              /* Nút đổi giờ */
              <button
                type="button"
                onClick={() => onEdit?.("time")}
                aria-label={t.changeTime(item.startTime, name)}
                className="-ml-2 inline-flex min-h-11 items-center rounded-control px-2 outline-none transition-colors hover:bg-board-raised focus-visible:ring-2 focus-visible:ring-board-accent"
              >
                <time className="font-condensed text-lg font-extrabold tabular-nums tracking-[0.04em] text-board-accent">
                  {item.startTime}
                </time>
              </button>
            ) : (
              /* Nút thêm giờ */
              <button
                type="button"
                onClick={() => onEdit?.("time")}
                aria-label={t.addTimeFor(name)}
                className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-board-chip-foreground outline-none transition-colors hover:bg-board-raised hover:text-board-foreground focus-visible:ring-2 focus-visible:ring-board-accent"
              >
                <Plus aria-hidden className="size-4" />
                {t.addTime}
              </button>
            )}
            <div className="flex shrink-0 items-center gap-1">
              {/* Nút Sửa điểm dừng */}
              <Button
                id={planItemEditButtonId(item.id)}
                type="button"
                variant="ghost"
                className={cn(boardButton, "px-3")}
                aria-label={t.editPlace(name)}
                onClick={() => onEdit?.("place")}
              >
                <Pencil aria-hidden />
                {t.edit}
              </Button>
              {/* Nút xóa khỏi ngày */}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={boardButton}
                aria-label={t.removeFromDay(place?.name ?? t.deletedPlaceLower, dayIndex)}
                onClick={onRemove}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          </div>
        ) : item.startTime ? (
          <time className="mb-0.5 block font-condensed text-lg font-extrabold tabular-nums tracking-[0.04em] text-board-accent">
            {item.startTime}
          </time>
        ) : null}

        {place ? (
          /* Nút xem địa điểm */
          <button
            type="button"
            onClick={() => onPlaceSelect(place.id)}
            className="text-left font-condensed text-2xl font-extrabold leading-tight text-board-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-board-accent"
          >
            {place.name}
          </button>
        ) : (
          <p className="font-condensed text-2xl font-extrabold leading-tight text-board-muted">
            {t.deletedPlace}
          </p>
        )}
        <p className="text-[0.8125rem] text-board-muted">
          {place ? (place.category ?? place.address ?? t.savedPlace) : t.removedFromTrip}
        </p>
        {item.notes ? (
          <p className="mt-1.5 max-w-prose whitespace-pre-line text-sm leading-6 text-board-foreground">
            {item.notes}
          </p>
        ) : null}
      </div>
    </div>
  );
}
