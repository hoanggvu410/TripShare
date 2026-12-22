import * as Y from "yjs";

import {
  decodePlanSnapshot,
  PLAN_SCHEMA_VERSION,
  type PlanDay,
  type PlanDocumentSnapshot,
  type PlanItem,
} from "@/modules/collaboration/domain/yjs-document";

/** Lấy danh sách ngày trong tài liệu lịch trình. */
function daysOf(document: Y.Doc): Y.Array<Y.Map<unknown>> {
  const root = document.getMap("root");
  if (root.get("schemaVersion") !== PLAN_SCHEMA_VERSION) throw new Error("Invalid Plan version.");
  const days = root.get("days");
  if (!(days instanceof Y.Array)) throw new Error("Invalid Plan day array.");
  return days as Y.Array<Y.Map<unknown>>;
}

/** Tìm một ngày theo id. */
function locateDay(document: Y.Doc, dayId: string) {
  const day = daysOf(document)
    .toArray()
    .find((value) => value.get("id") === dayId);
  if (!day) throw new Error("Plan day was not found.");
  const items = day.get("items");
  if (!(items instanceof Y.Array)) throw new Error("Invalid Plan item array.");
  return { day, items: items as Y.Array<Y.Map<unknown>> };
}

/** Tìm một điểm dừng theo id. */
function locateItem(document: Y.Doc, itemId: string) {
  for (const day of daysOf(document).toArray()) {
    const items = day.get("items");
    if (!(items instanceof Y.Array)) throw new Error("Invalid Plan item array.");
    const index = (items as Y.Array<Y.Map<unknown>>)
      .toArray()
      .findIndex((item) => item.get("id") === itemId);
    if (index >= 0) return { day, items: items as Y.Array<Y.Map<unknown>>, index };
  }
  throw new Error("Plan item was not found.");
}

/** Đánh lại thứ tự các điểm dừng. */
function normalize(items: Y.Array<Y.Map<unknown>>) {
  items.toArray().forEach((item, index) => item.set("order", index));
}

/** Đổi điểm dừng thành đối tượng Yjs. */
function mapItem(item: PlanItem): Y.Map<unknown> {
  const value = new Y.Map<unknown>();
  value.set("id", item.id);
  value.set("placeId", item.placeId);
  value.set("order", item.order);
  if (item.startTime != null) value.set("startTime", item.startTime);
  if (item.notes != null) value.set("notes", item.notes);
  return value;
}

/** Đổi một ngày thành đối tượng Yjs. */
function mapDay(day: PlanDay): Y.Map<unknown> {
  const value = new Y.Map<unknown>();
  value.set("id", day.id);
  value.set("dayIndex", day.dayIndex);
  value.set("date", day.date);
  if (day.notes != null) value.set("notes", day.notes);
  const items = new Y.Array<Y.Map<unknown>>();
  items.push(day.items.map(mapItem));
  value.set("items", items);
  return value;
}

/** Thêm điểm dừng vào một ngày. */
export function addPlanItem(
  document: Y.Doc,
  dayId: string,
  placeId: string,
  index: number,
): string {
  if (!placeId) throw new Error("An active Place must be selected.");
  const id = crypto.randomUUID();
  document.transact(() => {
    const { items } = locateDay(document, dayId);
    items.insert(Math.min(Math.max(index, 0), items.length), [
      mapItem({ id, placeId, order: 0, notes: null, startTime: null }),
    ]);
    normalize(items);
  });
  return id;
}

/** Xóa điểm dừng. */
export function removePlanItem(document: Y.Doc, itemId: string): void {
  document.transact(() => {
    const { items, index } = locateItem(document, itemId);
    items.delete(index, 1);
    normalize(items);
  });
}

/** Chuyển điểm dừng sang vị trí hoặc ngày khác. */
export function movePlanItem(
  document: Y.Doc,
  itemId: string,
  toDayId: string,
  toIndex: number,
): void {
  document.transact(() => {
    const source = locateItem(document, itemId);
    const destination = locateDay(document, toDayId);
    const current = source.items.get(source.index);
    const item: PlanItem = {
      id: String(current.get("id")),
      placeId: String(current.get("placeId")),
      order: 0,
      notes: (current.get("notes") as string | undefined) ?? null,
      startTime: (current.get("startTime") as string | undefined) ?? null,
    };
    source.items.delete(source.index, 1);
    destination.items.insert(Math.min(Math.max(toIndex, 0), destination.items.length), [
      mapItem(item),
    ]);
    normalize(source.items);
    if (destination.items !== source.items) normalize(destination.items);
  });
}

/** Đổi thứ tự điểm dừng trong cùng ngày. */
export function reorderPlanItem(document: Y.Doc, dayId: string, itemId: string, toIndex: number) {
  const source = locateItem(document, itemId);
  if (source.day.get("id") !== dayId) throw new Error("Item does not belong to the selected day.");
  movePlanItem(document, itemId, dayId, toIndex);
}

/** Sửa ghi chú của một ngày. */
export function setPlanDayNotes(document: Y.Doc, dayId: string, notes: string | null) {
  document.transact(() => {
    const { day } = locateDay(document, dayId);
    if (notes?.trim()) day.set("notes", notes.trim());
    else day.delete("notes");
  });
}

export const PLAN_NOTES_MAX_LENGTH = 4000;

/** Trip-wide notes ("General tips") at `root.notes`; empty or whitespace clears them. */
/** Sửa ghi chú chung của lịch trình. */
export function setPlanNotes(document: Y.Doc, notes: string | null) {
  document.transact(() => {
    daysOf(document);
    const root = document.getMap("root");
    const value = notes?.trim().slice(0, PLAN_NOTES_MAX_LENGTH);
    if (value) root.set("notes", value);
    else root.delete("notes");
  });
}

/** Sửa ghi chú của điểm dừng. */
export function setPlanItemNotes(document: Y.Doc, itemId: string, notes: string | null) {
  document.transact(() => {
    const { items, index } = locateItem(document, itemId);
    const item = items.get(index);
    if (notes?.trim()) item.set("notes", notes.trim());
    else item.delete("notes");
  });
}

const START_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const PLAN_ITEM_NOTES_MAX_LENGTH = 2000;

/** Sửa giờ bắt đầu của điểm dừng. */
export function setPlanItemStartTime(document: Y.Doc, itemId: string, time: string | null) {
  if (time != null && !START_TIME_PATTERN.test(time)) {
    throw new Error("Start time must use HH:mm.");
  }
  document.transact(() => {
    const { items, index } = locateItem(document, itemId);
    const item = items.get(index);
    if (time) item.set("startTime", time);
    else item.delete("startTime");
  });
}

/** Đổi địa điểm của điểm dừng. */
export function setPlanItemPlace(document: Y.Doc, itemId: string, placeId: string) {
  if (!placeId) throw new Error("An active Place must be selected.");
  document.transact(() => {
    const { items, index } = locateItem(document, itemId);
    items.get(index).set("placeId", placeId);
  });
}

/**
 * Plan 38 I2: what Save in a stop's Edit form changes. A missing key keeps the current value, so a
 * Save only overwrites what the person changed. `startTime`/`notes` of `null` clear the value.
 * `dayId` + `index` place the stop at that position (0-based) of that day.
 */
export interface PlanItemUpdate {
  placeId?: string;
  startTime?: string | null;
  notes?: string | null;
  dayId?: string;
  index?: number;
}

export type PlanItemUpdateResult =
  | { ok: true }
  /** Someone else removed the stop, or its day, while it was being edited. Nothing changed. */
  | { ok: false; reason: "ITEM_NOT_FOUND" | "DAY_NOT_FOUND" };

/** Tìm điểm dừng, không có thì trả null. */
function findItem(document: Y.Doc, itemId: string) {
  try {
    return locateItem(document, itemId);
  } catch {
    return null;
  }
}

/**
 * Applies a whole Edit form in one `document.transact`, so other people see a single change:
 * fields first, then a move when the day or position changes. Values equal to the current ones
 * are not written again.
 */
/** Cập nhật nhiều thông tin của điểm dừng cùng lúc. */
export function updatePlanItem(
  document: Y.Doc,
  itemId: string,
  update: PlanItemUpdate,
): PlanItemUpdateResult {
  if (update.placeId !== undefined && !update.placeId) {
    throw new Error("An active Place must be selected.");
  }
  if (update.startTime != null && !START_TIME_PATTERN.test(update.startTime)) {
    throw new Error("Start time must use HH:mm.");
  }
  let result: PlanItemUpdateResult = { ok: true };
  document.transact(() => {
    const source = findItem(document, itemId);
    if (!source) {
      result = { ok: false, reason: "ITEM_NOT_FOUND" };
      return;
    }
    const toDayId = update.dayId ?? String(source.day.get("id"));
    const destination = daysOf(document)
      .toArray()
      .find((day) => day.get("id") === toDayId);
    if (!destination) {
      result = { ok: false, reason: "DAY_NOT_FOUND" };
      return;
    }

    const item = source.items.get(source.index);
    if (update.placeId !== undefined && item.get("placeId") !== update.placeId) {
      item.set("placeId", update.placeId);
    }
    if (update.startTime !== undefined && (item.get("startTime") ?? null) !== update.startTime) {
      if (update.startTime) item.set("startTime", update.startTime);
      else item.delete("startTime");
    }
    if (update.notes !== undefined) {
      const notes = update.notes?.trim().slice(0, PLAN_ITEM_NOTES_MAX_LENGTH) || null;
      if ((item.get("notes") ?? null) !== notes) {
        if (notes) item.set("notes", notes);
        else item.delete("notes");
      }
    }

    const sameDay = toDayId === source.day.get("id");
    const toIndex = update.index ?? (sameDay ? source.index : Number.MAX_SAFE_INTEGER);
    if (!sameDay || toIndex !== source.index) movePlanItem(document, itemId, toDayId, toIndex);
  });
  return result;
}

/** Server-only calendar operation; ordinary UI must not call or expose this. */
/** Áp việc đổi ngày vào tài liệu lịch trình. */
export function applyCalendarTransformation(document: Y.Doc, target: PlanDocumentSnapshot): void {
  const current = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
  const currentIds = new Set(current.days.map((day) => day.id));
  const targetIds = new Set(target.days.map((day) => day.id));
  const days = daysOf(document);
  document.transact(() => {
    for (let index = days.length - 1; index >= 0; index--) {
      if (!targetIds.has(String(days.get(index).get("id")))) days.delete(index, 1);
    }
    target.days.forEach((day, index) => {
      if (!currentIds.has(day.id)) days.insert(index, [mapDay(day)]);
    });
    const mapped = new Map(days.toArray().map((day) => [String(day.get("id")), day]));
    target.days.forEach((day, index) => {
      const value = mapped.get(day.id);
      if (!value) throw new Error("Calendar transformation lost a day.");
      value.set("dayIndex", index + 1);
      value.set("date", day.date);
    });
  });
}

/** Plan 41 L3: đặt lại toàn bộ thứ tự điểm dừng của một ngày trong một lần cập nhật. */
export function orderPlanDay(document: Y.Doc, dayId: string, itemIds: string[]): void {
  document.transact(() => {
    itemIds.forEach((itemId, index) => reorderPlanItem(document, dayId, itemId, index));
  });
}
