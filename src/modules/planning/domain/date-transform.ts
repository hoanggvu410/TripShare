import { parseCalendarDate, serializeCalendarDate } from "@/shared/calendar/calendar-date";
import type { DateOperationKind } from "@/modules/planning/domain/date-intent";
import type { PlanDay, PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";

export class DateShrinkConflict extends Error {}

/** Liệt kê các ngày từ ngày đầu đến ngày cuối. */
function range(start: string, end: string): string[] {
  const first = parseCalendarDate(start).getTime();
  const last = parseCalendarDate(end).getTime();
  if (first > last) throw new Error("Invalid Trip date range.");
  const dates: string[] = [];
  for (let time = first; time <= last; time += 86_400_000) {
    dates.push(serializeCalendarDate(new Date(time)));
  }
  return dates;
}

/** Kiểm tra lịch trình khớp khoảng ngày. */
export function planMatchesDateRange(
  snapshot: PlanDocumentSnapshot,
  start: string,
  end: string,
): boolean {
  const expected = range(start, end);
  return (
    snapshot.days.length === expected.length &&
    snapshot.days.every((day, index) => day.date === expected[index])
  );
}

/** Calendar topology proof for a server-authorized date intent. Item edits on
 * retained days may continue while SQL materialization catches up. */
/** Kiểm tra lịch trình mới đúng với việc đổi ngày đã cho phép. */
export function matchesAuthorizedDateTarget(
  baseline: PlanDocumentSnapshot,
  target: PlanDocumentSnapshot,
  fromStart: string,
  fromEnd: string,
  toStart: string,
  toEnd: string,
): boolean {
  if (
    !planMatchesDateRange(baseline, fromStart, fromEnd) ||
    !planMatchesDateRange(target, toStart, toEnd)
  )
    return false;
  const kind = classifyDateChange(fromStart, fromEnd, toStart, toEnd);
  if (kind === "SHIFT") {
    return baseline.days.every((day, index) => day.id === target.days[index]?.id);
  }
  const oldByDate = new Map(baseline.days.map((day) => [day.date, day]));
  return target.days.every((day) => {
    const old = oldByDate.get(day.date);
    return old
      ? old.id === day.id
      : kind !== "SHRINK" && day.items.length === 0 && !day.notes?.trim();
  });
}

/** Phân loại kiểu đổi ngày (dời, thêm, bớt). */
export function classifyDateChange(
  fromStart: string,
  fromEnd: string,
  toStart: string,
  toEnd: string,
): DateOperationKind {
  const before = range(fromStart, fromEnd);
  const after = range(toStart, toEnd);
  if (before.length === after.length) return "SHIFT";
  if (after.length < before.length && toStart >= fromStart && toEnd <= fromEnd) return "SHRINK";
  if (after.length > before.length && toStart <= fromStart && toEnd >= fromEnd) {
    return toStart < fromStart ? "EXTEND_START" : "EXTEND_END";
  }
  throw new Error("Date range change must shift, extend, or shrink approved boundaries.");
}

/**
 * The changes that lead from one range to the other, each of a kind `classifyDateChange` accepts.
 * Usually one. A trip that moves and also changes length needs two: a longer trip moves first and
 * then gets days at the end; a shorter one drops its last days first, so a day that still has
 * content stops the change before anything moved. Repeating the call after a failed second step
 * finishes the change.
 */
/** Tách việc đổi ngày thành các bước được hỗ trợ. */
export function dateChangeSteps(
  from: { startDate: string; endDate: string },
  to: { startDate: string; endDate: string },
): { startDate: string; endDate: string }[] {
  if (to.startDate > to.endDate) return [to];
  const before = range(from.startDate, from.endDate);
  const after = range(to.startDate, to.endDate);
  const contained = to.startDate >= from.startDate && to.endDate <= from.endDate;
  const covers = to.startDate <= from.startDate && to.endDate >= from.endDate;
  if (before.length === after.length || contained || covers) return [to];
  return after.length < before.length
    ? [{ startDate: from.startDate, endDate: before[after.length - 1] }, to]
    : [{ startDate: to.startDate, endDate: after[before.length - 1] }, to];
}

/** Chuyển lịch trình sang khoảng ngày mới. */
export function transformDateRange(
  snapshot: PlanDocumentSnapshot,
  fromStart: string,
  fromEnd: string,
  toStart: string,
  toEnd: string,
): { snapshot: PlanDocumentSnapshot; kind: DateOperationKind } {
  const oldDates = range(fromStart, fromEnd);
  const newDates = range(toStart, toEnd);
  if (
    snapshot.days.length !== oldDates.length ||
    snapshot.days.some((day, index) => day.date !== oldDates[index])
  ) {
    throw new Error("Canonical Plan dates do not match the expected Trip range.");
  }
  const kind = classifyDateChange(fromStart, fromEnd, toStart, toEnd);
  let days: PlanDay[];
  if (kind === "SHIFT") {
    days = snapshot.days.map((day, index) => ({
      ...day,
      dayIndex: index + 1,
      date: newDates[index],
    }));
  } else {
    const byDate = new Map(snapshot.days.map((day) => [day.date, day]));
    if (kind === "SHRINK") {
      const retained = new Set(newDates);
      for (const day of snapshot.days) {
        if (!retained.has(day.date) && (day.items.length > 0 || Boolean(day.notes?.trim()))) {
          throw new DateShrinkConflict("Move or clear content from removed days before shrinking.");
        }
      }
    }
    days = newDates.map((date, index) => {
      const existing = byDate.get(date);
      return existing
        ? { ...existing, date, dayIndex: index + 1 }
        : { id: crypto.randomUUID(), date, dayIndex: index + 1, notes: null, items: [] };
    });
  }
  // Trip-wide notes (M9-F7) are not calendar data: carry them through every date change, since a
  // shrink recreates the room from this snapshot.
  return {
    snapshot: { schemaVersion: 1, ...(snapshot.notes ? { notes: snapshot.notes } : {}), days },
    kind,
  };
}
