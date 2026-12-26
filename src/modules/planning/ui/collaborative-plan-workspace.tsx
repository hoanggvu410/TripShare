"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type * as Y from "yjs";

import { Badge } from "@/shared/ui/badge";
import { formatDate } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import type { PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";
import { parsePlanTime } from "@/modules/planning/domain/plan-time";
import {
  addPlanItem,
  movePlanItem,
  orderPlanDay,
  removePlanItem,
  PLAN_NOTES_MAX_LENGTH,
  setPlanDayNotes,
  setPlanNotes,
  updatePlanItem,
  type PlanItemUpdate,
} from "@/modules/planning/domain/yjs-mutations";
import { PlanItemEditor, type PlanItemEditorFocus } from "@/modules/planning/ui/plan-item-editor";
import { PlanItemRow, planItemEditButtonId } from "@/modules/planning/ui/plan-item-row";
import { DayRouteSummary, TravelLeg } from "@/modules/planning/ui/day-route";
import {
  mergeNote,
  TRIP_NOTES_KEY,
  createPlanSession,
  type EditorState,
  type PlanSession,
} from "@/modules/planning/ui/plan-session";
import { SavedPlacePicker } from "@/modules/planning/ui/saved-place-picker";
import { planningMessages } from "@/modules/planning/ui/messages";

/** English text of the notice; the component shows the current locale's. */
export const STOP_REMOVED_MESSAGE = planningMessages.en.board.stopRemoved;

/** Plan 38 I-D10: a place created from "Add a new place…", to add to `dayId` (or fill `itemId`'s Edit form). */
export interface PendingPlaceAddition {
  dayId: string;
  placeId: string;
  /** Set when the request came from a stop's Edit form: fill its Place instead of adding a stop. */
  itemId?: string;
}

const DAY_NOTES_MAX_LENGTH = 2000;

/** Tìm điểm dừng và ngày của nó. */
function locateItem(snapshot: PlanDocumentSnapshot, itemId: string) {
  for (const day of snapshot.days) {
    const index = day.items.findIndex((item) => item.id === itemId);
    if (index >= 0) return { dayId: day.id, index };
  }
  return null;
}

/** Khu vực lập kế hoạch cộng tác theo ngày. */
export function CollaborativePlanWorkspace({
  document,
  snapshot,
  places,
  canWrite,
  onPlaceSelect,
  onRouteChange,
  onRequestNewPlace,
  pendingAddition = null,
  onPendingAdditionHandled,
  session: sharedSession,
}: {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
  places: PlaceDto[];
  canWrite: boolean;
  onPlaceSelect: (placeId: string) => void;
  onRouteChange: (placeIds: string[]) => void;
  /** "Add a new place…": open the Add place sheet for this day (and this stop's Edit form). */
  onRequestNewPlace?: (dayId: string, itemId?: string) => void;
  pendingAddition?: PendingPlaceAddition | null;
  onPendingAdditionHandled?: () => void;
  /** Keeps the open day, the Edit form and unsaved notes while the room reconnects. */
  session?: PlanSession;
}) {
  const locale = useLocale();
  const t = planningMessages[locale].board;
  const placeText = planningMessages[locale].workspace;
  const [ownSession] = useState(createPlanSession);
  const session = sharedSession ?? ownSession;
  const [selectedDayId, setSelectedDayId] = useState(() => session.read().selectedDayId);
  const [editor, setEditor] = useState<EditorState | null>(() => session.read().editor);
  /** Đọc các ghi chú đang gõ. */
  const readDrafts = () => session.read().noteDrafts;
  const noteDrafts = useSyncExternalStore(session.subscribe, readDrafts, readDrafts);
  /** Đọc ghi chú của ngày không còn nữa. */
  const readOrphan = () => session.read().orphanedNote;
  const orphanedNote = useSyncExternalStore(session.subscribe, readOrphan, readOrphan);
  const [notice, setNotice] = useState<string | null>(null);
  const [sortedDayId, setSortedDayId] = useState<string | null>(null);
  const [seenAddition, setSeenAddition] = useState<PendingPlaceAddition | null>(null);
  const focusAfterRender = useRef<string | null>(null);
  const handledAddition = useRef<PendingPlaceAddition | null>(null);
  const draftsSettled = useRef(false);
  const placeById = new Map(places.map((place) => [place.id, place]));

  // Someone else removed or moved the stop being edited (state adjusted during render).
  const editing = editor ? locateItem(snapshot, editor.itemId) : null;
  if (editor && !editing) {
    setEditor(null);
    setNotice(t.stopRemoved);
  } else if (editing && selectedDayId !== editing.dayId) {
    setSelectedDayId(editing.dayId);
  }

  // A place created for this stop's Edit form fills its Place field.
  if (pendingAddition !== seenAddition) {
    setSeenAddition(pendingAddition);
    const itemId = pendingAddition?.itemId;
    if (pendingAddition && itemId && editor?.itemId === itemId) {
      setEditor({ ...editor, draft: { ...editor.draft, placeId: pendingAddition.placeId } });
    }
  }

  const selectedDay = snapshot.days.find((day) => day.id === selectedDayId) ?? snapshot.days[0];

  useEffect(() => {
    onRouteChange(selectedDay?.items.map((item) => item.placeId) ?? []);
  }, [onRouteChange, selectedDay]);

  // A place created for a day is added to the end of that day, once.
  useEffect(() => {
    if (!pendingAddition || !canWrite || handledAddition.current === pendingAddition) return;
    handledAddition.current = pendingAddition;
    const day = snapshot.days.find((candidate) => candidate.id === pendingAddition.dayId);
    if (!pendingAddition.itemId && day) {
      addPlanItem(document, day.id, pendingAddition.placeId, day.items.length);
    }
    onPendingAdditionHandled?.();
  }, [canWrite, document, onPendingAdditionHandled, pendingAddition, snapshot.days]);

  // Notes typed before the plan reconnected are saved as soon as it can be edited again.
  useEffect(() => {
    if (!canWrite) {
      draftsSettled.current = false;
      return;
    }
    if (draftsSettled.current) return;
    draftsSettled.current = true;
    const drafts = session.read().noteDrafts;
    const orphaned: string[] = [];
    for (const [key, draft] of Object.entries(drafts)) {
      const day = snapshot.days.find((candidate) => candidate.id === key);
      if (key === TRIP_NOTES_KEY) {
        setPlanNotes(document, mergeNote(draft, snapshot.notes ?? ""));
      } else if (day) {
        const text = mergeNote(draft, day.notes ?? "");
        setPlanDayNotes(document, day.id, text.slice(0, DAY_NOTES_MAX_LENGTH));
      } else if (draft.text.trim()) {
        orphaned.push(draft.text.trim());
      }
    }
    if (Object.keys(drafts).length) session.update({ noteDrafts: {} });
    if (orphaned.length) session.update({ orphanedNote: orphaned.join("\n") });
  }, [canWrite, document, session, snapshot]);

  useEffect(() => {
    session.update({ selectedDayId, editor });
  }, [editor, selectedDayId, session]);

  // Return focus to a stop's Edit button after its form closes.
  useEffect(() => {
    if (!focusAfterRender.current) return;
    const target = window.document.getElementById(focusAfterRender.current);
    focusAfterRender.current = null;
    target?.focus();
  });

  /** Giữ chữ đang gõ của một ghi chú. */
  function draftNote(key: string, saved: string, text: string) {
    const drafts = session.read().noteDrafts;
    session.update({
      noteDrafts: { ...drafts, [key]: { base: drafts[key]?.base ?? saved, text } },
    });
  }

  /** Lưu ghi chú khi rời ô nhập. */
  function commitNote(key: string, saved: string) {
    const { [key]: draft, ...others } = session.read().noteDrafts;
    if (!draft || !canWrite) return;
    const text = mergeNote(draft, saved);
    if (key === TRIP_NOTES_KEY) setPlanNotes(document, text);
    else setPlanDayNotes(document, key, text.slice(0, DAY_NOTES_MAX_LENGTH));
    // Saving a new note means the text of the missing day has been dealt with.
    session.update({ noteDrafts: others, orphanedNote: null });
  }

  /** Mở form sửa một điểm dừng. */
  function openEditor(dayId: string, index: number, focus: PlanItemEditorFocus) {
    const item = snapshot.days.find((day) => day.id === dayId)?.items[index];
    if (!item) return;
    const original = {
      placeId: item.placeId,
      startTime: item.startTime ?? null,
      notes: item.notes ?? null,
      dayId,
      index,
    };
    setNotice(null);
    setEditor({
      itemId: item.id,
      focus,
      original,
      draft: {
        placeId: item.placeId,
        timeText: original.startTime ?? "",
        notes: original.notes ?? "",
        dayId,
        index,
      },
      error: null,
    });
  }

  /** Đóng form sửa. */
  function closeEditor(itemId: string) {
    setEditor(null);
    focusAfterRender.current = planItemEditButtonId(itemId);
  }

  /** Lưu thay đổi của điểm dừng. */
  function saveEditor(current: EditorState) {
    const time = parsePlanTime(current.draft.timeText);
    if (!time.ok || !current.draft.placeId) return;
    const { original, draft } = current;
    const update: PlanItemUpdate = {};
    if (draft.placeId !== original.placeId) update.placeId = draft.placeId;
    if (time.time !== original.startTime) update.startTime = time.time;
    if ((draft.notes.trim() || null) !== original.notes) update.notes = draft.notes;
    if (draft.dayId !== original.dayId || draft.index !== original.index) {
      update.dayId = draft.dayId;
      update.index = draft.index;
    }
    const result = updatePlanItem(document, current.itemId, update);
    if (!result.ok) {
      if (result.reason === "ITEM_NOT_FOUND") {
        setEditor(null);
        setNotice(t.stopRemoved);
      } else {
        setEditor({ ...current, error: t.dayRemoved });
      }
      return;
    }
    // The view follows a stop moved to another day.
    setSelectedDayId(draft.dayId);
    closeEditor(current.itemId);
  }

  const editorDays = snapshot.days.map((day) => ({
    id: day.id,
    dayIndex: day.dayIndex,
    date: day.date,
    itemCount: day.items.length,
  }));

  return (
    /* Khu vực lịch trình cộng tác */
    <section aria-label={t.section} className="mt-5 space-y-4">
      {canWrite ? (
        <div>
          <label className="block text-sm font-semibold" htmlFor="trip-notes">
            {t.tripNotes}
          </label>
          {/* Ô ghi chú chung của chuyến đi */}
          <textarea
            id="trip-notes"
            value={noteDrafts[TRIP_NOTES_KEY]?.text ?? snapshot.notes ?? ""}
            rows={3}
            maxLength={PLAN_NOTES_MAX_LENGTH}
            placeholder={t.tripNotesPlaceholder}
            onChange={(event) =>
              draftNote(TRIP_NOTES_KEY, snapshot.notes ?? "", event.target.value)
            }
            onBlur={() => commitNote(TRIP_NOTES_KEY, snapshot.notes ?? "")}
            className="mt-1.5 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          />
        </div>
      ) : snapshot.notes ? (
        /* Khối hiển thị ghi chú chuyến đi */
        <section aria-labelledby="trip-notes-heading">
          <h2 id="trip-notes-heading" className="text-sm font-semibold">
            {t.tripNotes}
          </h2>
          <p className="mt-1 whitespace-pre-line text-[0.9375rem] leading-6">{snapshot.notes}</p>
        </section>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]">
            {t.tripDays}
          </h2>
        </div>
        <Badge variant={canWrite ? "primary" : "neutral"}>
          {canWrite ? t.collaborative : t.viewOnly}
        </Badge>
      </div>
      {snapshot.days.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t.chooseDay}>
          {snapshot.days.map((day) => (
            /* Nút chọn ngày */
            <button
              key={day.id}
              type="button"
              aria-pressed={selectedDay?.id === day.id}
              onClick={() => {
                // Switching days drops an open Edit form, like Cancel.
                if (editor && day.id !== selectedDay?.id) setEditor(null);
                setNotice(null);
                setSelectedDayId(day.id);
              }}
              className={`min-h-14 shrink-0 rounded-control px-4 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${selectedDay?.id === day.id ? "bg-foreground text-background" : "bg-surface shadow-[inset_0_0_0_1px_var(--border)] hover:shadow-[inset_0_0_0_1px_var(--border-strong)]"}`}
            >
              <span className="block font-condensed text-lg font-extrabold leading-tight">
                {t.day(day.dayIndex)}
              </span>
              <span
                className={`block text-xs ${selectedDay?.id === day.id ? "text-background/75" : "text-muted-foreground"}`}
              >
                {formatDate(locale, day.date, { year: false })} ·{" "}
                <span>{placeText.placesCount(day.items.length)}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-card border-2 border-dashed border-border bg-surface-muted p-5 text-sm text-muted-foreground">
          {t.noDays}
        </p>
      )}
      <div>
        {snapshot.days
          .filter((day) => day.id === selectedDay?.id)
          .map((day) => (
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
                    {t.day(day.dayIndex)}
                  </h3>
                  <p className="text-sm text-board-muted">{formatDate(locale, day.date)}</p>
                </div>
                <DayRouteSummary
                  day={day}
                  placeById={placeById}
                  canWrite={canWrite && !editor}
                  countText={placeText.placesCount(day.items.length)}
                  onSort={(itemIds) => {
                    orderPlanDay(document, day.id, itemIds);
                    setSortedDayId(day.id);
                  }}
                />
              </div>
              {sortedDayId === day.id ? (
                <p role="status" className="mt-2 text-sm text-board-muted">
                  {t.sorted}
                </p>
              ) : null}
              <label
                className="mt-4 block text-sm font-semibold text-board-muted"
                htmlFor={`day-notes-${day.id}`}
              >
                {t.dayNotes}
              </label>
              {/* Ô ghi chú của ngày */}
              <textarea
                id={`day-notes-${day.id}`}
                value={noteDrafts[day.id]?.text ?? day.notes ?? ""}
                disabled={!canWrite}
                rows={2}
                maxLength={DAY_NOTES_MAX_LENGTH}
                onChange={(event) => draftNote(day.id, day.notes ?? "", event.target.value)}
                onBlur={() => commitNote(day.id, day.notes ?? "")}
                className="mt-1.5 w-full rounded-[0.75rem] bg-board-raised px-3.5 py-2.5 text-sm text-board-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] outline-none placeholder:text-board-muted focus-visible:ring-2 focus-visible:ring-board-accent disabled:opacity-60"
              />

              {notice || orphanedNote ? (
                <p
                  role="alert"
                  className="mt-4 whitespace-pre-line rounded-control bg-board-raised px-3.5 py-2.5 text-sm font-semibold text-board-foreground shadow-[inset_0_0_0_1px_rgb(234_152_54/0.55)]"
                >
                  {notice ?? (orphanedNote ? t.noteDayRemoved(orphanedNote) : null)}
                </p>
              ) : null}

              {day.items.length ? (
                <ol className="mt-3">
                  {day.items.map((item, itemIndex) => {
                    const place = placeById.get(item.placeId);
                    const isEditing = canWrite && editor?.itemId === item.id;
                    const draggable = canWrite && !editor;
                    return (
                      <li
                        key={item.id}
                        draggable={draggable}
                        onDragStart={
                          draggable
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
                        {itemIndex > 0 ? (
                          <TravelLeg
                            from={placeById.get(day.items[itemIndex - 1].placeId)}
                            to={place}
                          />
                        ) : null}
                        {isEditing && editor ? (
                          <PlanItemEditor
                            itemId={item.id}
                            placeName={place?.name ?? t.deletedPlace}
                            draft={editor.draft}
                            onDraftChange={(draft) => setEditor({ ...editor, draft, error: null })}
                            original={editor.original}
                            days={editorDays}
                            places={places}
                            focus={editor.focus}
                            error={editor.error}
                            onSave={() => saveEditor(editor)}
                            onCancel={() => closeEditor(item.id)}
                            onRequestNewPlace={
                              onRequestNewPlace
                                ? () => onRequestNewPlace(day.id, item.id)
                                : undefined
                            }
                          />
                        ) : (
                          <PlanItemRow
                            item={item}
                            place={place}
                            dayIndex={day.dayIndex}
                            canWrite={canWrite}
                            onPlaceSelect={onPlaceSelect}
                            onEdit={
                              canWrite ? (focus) => openEditor(day.id, itemIndex, focus) : undefined
                            }
                            onRemove={() => removePlanItem(document, item.id)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <div className="mt-4 rounded-card border-2 border-dashed border-white/20 p-5">
                  <p className="font-condensed text-2xl font-extrabold">{t.noPlaces}</p>
                  {canWrite ? <p className="mt-1 text-sm text-board-muted">{t.pickSaved}</p> : null}
                </div>
              )}

              {canWrite ? (
                <div className="mt-5">
                  <label
                    className="block text-sm font-semibold text-board-muted"
                    htmlFor={`add-place-${day.id}`}
                  >
                    {t.addPlaceToDay(day.dayIndex)}
                  </label>
                  <div className="mt-1.5">
                    {/* Ô chọn địa điểm để thêm vào ngày */}
                    <SavedPlacePicker
                      id={`add-place-${day.id}`}
                      places={places}
                      onSelect={(place) =>
                        addPlanItem(document, day.id, place.id, day.items.length)
                      }
                      announceSelection={(place) => t.addedToDay(place.name, day.dayIndex)}
                      onAddNew={onRequestNewPlace ? () => onRequestNewPlace(day.id) : undefined}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ))}
      </div>
    </section>
  );
}
