"use client";

import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";

import type { PlaceDto } from "@/modules/planning/domain/dto";
import { parsePlanTime } from "@/modules/planning/domain/plan-time";
import { SavedPlacePicker } from "@/modules/planning/ui/saved-place-picker";
import { boardFieldClass, PlanTimeField } from "@/modules/planning/ui/plan-time-field";
import { planningMessages } from "@/modules/planning/ui/messages";
import { formatDate } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

/** Everything the Edit form changes; nothing reaches the shared plan until Save (I-D7). */
export interface PlanItemDraft {
  placeId: string;
  /** What is typed in the time field; read with `parsePlanTime` on Save. */
  timeText: string;
  notes: string;
  dayId: string;
  /** 0-based position in `dayId` after Save. */
  index: number;
}

export interface PlanItemEditorDay {
  id: string;
  dayIndex: number;
  date: string;
  itemCount: number;
}

export type PlanItemEditorFocus = "place" | "time";

/** A ghost button on the dark board. */
export const boardGhostButton =
  "text-board-foreground hover:bg-board-raised focus-visible:ring-board-accent focus-visible:ring-offset-board disabled:opacity-40";

const selectClass = cn(
  boardFieldClass,
  "mt-1.5 h-12 cursor-pointer appearance-none pr-10 font-medium scheme-dark",
);

/** Ô chọn kiểu bảng chuyến bay. */
function BoardSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-semibold text-board-muted">
        {label}
      </label>
      <div className="relative">
        {/* Ô chọn */}
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={selectClass}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3.5 top-1/2 mt-[3px] size-4 -translate-y-1/2 text-board-muted"
        />
      </div>
    </div>
  );
}

/** True when the draft can be saved: a place is chosen and the time reads as `HH:mm` or empty. */
/** Kiểm tra bản sửa điểm dừng lưu được chưa. */
export function canSavePlanItemDraft(draft: PlanItemDraft): boolean {
  return Boolean(draft.placeId) && parsePlanTime(draft.timeText).ok;
}

/**
 * Plan 38 §4.2: one stop's Edit form, shown in place of its row. Changes stay in `draft` until
 * Save; Cancel or Escape drop them.
 */
/** Form sửa một điểm dừng (có Lưu và Hủy). */
export function PlanItemEditor({
  itemId,
  placeName,
  draft,
  onDraftChange,
  original,
  days,
  places,
  focus,
  error,
  onSave,
  onCancel,
  onRequestNewPlace,
}: {
  itemId: string;
  /** Name of the stop's current place, for the form's accessible name. */
  placeName: string;
  draft: PlanItemDraft;
  onDraftChange: (draft: PlanItemDraft) => void;
  /** Where the stop is now, so the Position list can count it once. */
  original: { dayId: string; index: number };
  days: PlanItemEditorDay[];
  places: PlaceDto[];
  focus: PlanItemEditorFocus;
  error?: string | null;
  onSave: () => void;
  onCancel: () => void;
  /** "Add a new place…": the created place fills the Place field of this draft. */
  onRequestNewPlace?: () => void;
}) {
  const locale = useLocale();
  const t = planningMessages[locale].editor;
  const formRef = useRef<HTMLFormElement>(null);
  const placeRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    formRef.current?.scrollIntoView?.({ block: "nearest" });
    const field = focus === "time" ? timeRef.current : placeRef.current;
    field?.focus();
    if (focus === "time") timeRef.current?.select();
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Cập nhật một trường của bản đang sửa. */
  const set = (patch: Partial<PlanItemDraft>) => onDraftChange({ ...draft, ...patch });
  const targetDay = days.find((day) => day.id === draft.dayId);
  // Moving to another day adds one slot there; within its own day the stop only changes place.
  const slots = Math.max(1, (targetDay?.itemCount ?? 0) + (draft.dayId === original.dayId ? 0 : 1));
  const canSave = canSavePlanItemDraft(draft);

  return (
    /* Form sửa điểm dừng */
    <form
      ref={formRef}
      aria-label={t.editPlace(placeName)}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSave();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        onCancel();
      }}
      className="scroll-my-4 rounded-card p-4 shadow-[inset_0_0_0_1.5px_rgb(234_152_54/0.55)] sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9.5rem]">
        <div className="min-w-0">
          <label
            htmlFor={`edit-place-${itemId}`}
            className="block text-sm font-semibold text-board-muted"
          >
            {t.place}
          </label>
          <div className="mt-1.5">
            {/* Ô chọn địa điểm */}
            <SavedPlacePicker
              id={`edit-place-${itemId}`}
              inputRef={placeRef}
              places={places}
              value={draft.placeId}
              onSelect={(place) => set({ placeId: place.id })}
              onAddNew={onRequestNewPlace}
            />
          </div>
        </div>
        {/* Ô nhập giờ */}
        <PlanTimeField
          id={`edit-time-${itemId}`}
          inputRef={timeRef}
          value={draft.timeText}
          onValueChange={(timeText) => set({ timeText })}
        />
      </div>

      <div className="mt-4">
        <label
          htmlFor={`edit-notes-${itemId}`}
          className="block text-sm font-semibold text-board-muted"
        >
          {t.note}
        </label>
        {/* Ô ghi chú điểm dừng */}
        <textarea
          id={`edit-notes-${itemId}`}
          value={draft.notes}
          onChange={(event) => set({ notes: event.target.value })}
          rows={3}
          maxLength={2000}
          placeholder={t.notePlaceholder}
          className={cn(boardFieldClass, "mt-1.5 resize-y py-2.5 text-sm leading-6")}
        />
      </div>

      <div className="mt-4 grid gap-3 min-[420px]:grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)]">
        {/* Ô chọn ngày */}
        <BoardSelect
          id={`edit-day-${itemId}`}
          label={t.day}
          value={draft.dayId}
          onChange={(dayId) => {
            const day = days.find((candidate) => candidate.id === dayId);
            set({
              dayId,
              // Back to its own day: where it was. Another day: the end of that day.
              index: dayId === original.dayId ? original.index : (day?.itemCount ?? 0),
            });
          }}
        >
          {days.map((day) => (
            <option key={day.id} value={day.id}>
              {t.dayOption(day.dayIndex, formatDate(locale, day.date, { year: false }))}
            </option>
          ))}
        </BoardSelect>
        {/* Ô chọn vị trí trong ngày */}
        <BoardSelect
          id={`edit-position-${itemId}`}
          label={t.position}
          value={String(Math.min(draft.index, slots - 1))}
          onChange={(value) => set({ index: Number(value) })}
        >
          {Array.from({ length: slots }, (_, index) => (
            <option key={index} value={index}>
              {t.positionOption(index + 1, slots)}
            </option>
          ))}
        </BoardSelect>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-crab">
          {error}
        </p>
      ) : null}

      <div className="mt-5 flex justify-end gap-2.5 border-t border-dashed border-white/20 pt-4">
        {/* Nút Hủy */}
        <Button
          type="button"
          variant="ghost"
          className={cn(boardGhostButton, "flex-1 sm:flex-none")}
          onClick={onCancel}
        >
          {t.cancel}
        </Button>
        {/* Nút Lưu */}
        <Button
          type="submit"
          className="flex-1 focus-visible:ring-offset-board sm:flex-none sm:min-w-28"
          disabled={!canSave}
        >
          {t.save}
        </Button>
      </div>
    </form>
  );
}
