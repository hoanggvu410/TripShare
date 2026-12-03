import * as Y from "yjs";

import { isCalendarDate } from "@/shared/calendar/calendar-date";

export const PLAN_SCHEMA_VERSION = 1;

export interface PlanItem {
  id: string;
  placeId: string;
  order: number;
  startTime?: string | null;
  notes?: string | null;
}

export interface PlanDay {
  id: string;
  dayIndex: number;
  date: string;
  notes?: string | null;
  items: PlanItem[];
}

export interface PlanDocumentSnapshot {
  schemaVersion: typeof PLAN_SCHEMA_VERSION;
  /** Trip-wide notes ("General tips"), stored at `root.notes`; absent when empty. */
  notes?: string | null;
  days: PlanDay[];
}

/** Kiểm tra snapshot lịch trình đúng định dạng chuẩn. */
function assertCanonicalSnapshot(snapshot: PlanDocumentSnapshot): void {
  if (snapshot.schemaVersion !== PLAN_SCHEMA_VERSION) throw new Error("Unsupported Plan schema.");
  const dayIds = new Set<string>();
  const itemIds = new Set<string>();
  snapshot.days.forEach((day, dayPosition) => {
    if (!day.id || dayIds.has(day.id)) throw new Error("Plan day IDs must be stable and unique.");
    dayIds.add(day.id);
    if (day.dayIndex !== dayPosition + 1 || !isCalendarDate(day.date)) {
      throw new Error("Plan days must use 1-based order and calendar dates.");
    }
    day.items.forEach((item, itemPosition) => {
      if (!item.id || itemIds.has(item.id) || !item.placeId) {
        throw new Error("Plan item IDs must be stable, unique, and reference a Place.");
      }
      itemIds.add(item.id);
      if (item.order !== itemPosition) throw new Error("Plan item order must be zero-based.");
      if (item.startTime != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.startTime)) {
        throw new Error("Plan item startTime must use HH:mm.");
      }
    });
  });
}

/** Đổi snapshot lịch trình thành tài liệu Yjs. */
function snapshotToDocument(snapshot: PlanDocumentSnapshot): Y.Doc {
  assertCanonicalSnapshot(snapshot);
  const document = new Y.Doc();
  const root = document.getMap("root");
  const days = new Y.Array<Y.Map<unknown>>();
  root.set("schemaVersion", PLAN_SCHEMA_VERSION);
  if (snapshot.notes != null && snapshot.notes !== "") root.set("notes", snapshot.notes);
  root.set("days", days);
  days.push(
    snapshot.days.map((day) => {
      const dayMap = new Y.Map<unknown>();
      dayMap.set("id", day.id);
      dayMap.set("dayIndex", day.dayIndex);
      dayMap.set("date", day.date);
      if (day.notes != null) dayMap.set("notes", day.notes);
      const items = new Y.Array<Y.Map<unknown>>();
      dayMap.set("items", items);
      items.push(
        day.items.map((item) => {
          const itemMap = new Y.Map<unknown>();
          itemMap.set("id", item.id);
          itemMap.set("placeId", item.placeId);
          itemMap.set("order", item.order);
          if (item.startTime != null) itemMap.set("startTime", item.startTime);
          if (item.notes != null) itemMap.set("notes", item.notes);
          return itemMap;
        }),
      );
      return dayMap;
    }),
  );
  return document;
}

/** Tạo tài liệu lịch trình rỗng. */
export function createEmptyPlanDocument(): Uint8Array {
  return encodePlanDocument({ schemaVersion: PLAN_SCHEMA_VERSION, days: [] });
}

/** Mã hóa snapshot lịch trình thành dạng nhị phân. */
export function encodePlanDocument(snapshot: PlanDocumentSnapshot): Uint8Array {
  return Y.encodeStateAsUpdate(snapshotToDocument(snapshot));
}

/** Giải mã nhị phân thành tài liệu Yjs. */
export function decodePlanDocument(state: Uint8Array): Y.Doc {
  const document = new Y.Doc();
  Y.applyUpdate(document, state);
  const root = document.getMap("root");
  if (root.get("schemaVersion") !== PLAN_SCHEMA_VERSION || !(root.get("days") instanceof Y.Array)) {
    throw new Error("Invalid TripShare Plan document.");
  }
  return document;
}

/** Giải mã nhị phân thành snapshot lịch trình. */
export function decodePlanSnapshot(state: Uint8Array): PlanDocumentSnapshot {
  const root = decodePlanDocument(state).getMap("root");
  const days = root.get("days") as Y.Array<Y.Map<unknown>>;
  const notes = root.get("notes");
  const snapshot: PlanDocumentSnapshot = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    ...(typeof notes === "string" && notes !== "" ? { notes } : {}),
    days: days.toArray().map((day) => {
      const items = day.get("items");
      if (!(items instanceof Y.Array)) throw new Error("Invalid TripShare Plan day.");
      return {
        id: String(day.get("id") ?? ""),
        dayIndex: Number(day.get("dayIndex")),
        date: String(day.get("date") ?? ""),
        notes: typeof day.get("notes") === "string" ? (day.get("notes") as string) : null,
        items: (items as Y.Array<Y.Map<unknown>>).toArray().map((item) => ({
          id: String(item.get("id") ?? ""),
          placeId: String(item.get("placeId") ?? ""),
          order: Number(item.get("order")),
          startTime:
            typeof item.get("startTime") === "string" ? (item.get("startTime") as string) : null,
          notes: typeof item.get("notes") === "string" ? (item.get("notes") as string) : null,
        })),
      };
    }),
  };
  assertCanonicalSnapshot(snapshot);
  return snapshot;
}
