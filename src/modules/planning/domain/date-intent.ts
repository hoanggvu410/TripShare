import { isCalendarDate } from "@/shared/calendar/calendar-date";

export type DateOperationKind = "SHIFT" | "EXTEND_START" | "EXTEND_END" | "SHRINK";
export type DateIntentPhase = "PREPARED" | "YJS_APPLIED";

export interface PendingDateChange {
  version: 1;
  operationId: string;
  actorUserId: string;
  fromStartDate: string;
  fromEndDate: string;
  toStartDate: string;
  toEndDate: string;
  operationKind: DateOperationKind;
  phase: DateIntentPhase;
  createdAt: string;
}

interface EncodedIntent {
  v: 1;
  id: string;
  a: string;
  fs: string;
  fe: string;
  ts: string;
  te: string;
  k: "S" | "B" | "E" | "R";
  p: "P" | "Y";
  c: string;
}

const kindCodes = {
  SHIFT: "S",
  EXTEND_START: "B",
  EXTEND_END: "E",
  SHRINK: "R",
} as const;
const decodedKinds = {
  S: "SHIFT",
  B: "EXTEND_START",
  E: "EXTEND_END",
  R: "SHRINK",
} as const;

/** Tạo yêu cầu đổi ngày chuyến đi đang chờ. */
export function newDateIntent(
  actorUserId: string,
  fromStartDate: string,
  fromEndDate: string,
  toStartDate: string,
  toEndDate: string,
  operationKind: DateOperationKind,
): PendingDateChange {
  return {
    version: 1,
    operationId: crypto.randomUUID(),
    actorUserId,
    fromStartDate,
    fromEndDate,
    toStartDate,
    toEndDate,
    operationKind,
    phase: "PREPARED",
    createdAt: new Date().toISOString(),
  };
}

/** Mã hóa yêu cầu đổi ngày thành chuỗi. */
export function encodeDateIntent(intent: PendingDateChange): string {
  const encoded: EncodedIntent = {
    v: 1,
    id: intent.operationId,
    a: intent.actorUserId,
    fs: intent.fromStartDate,
    fe: intent.fromEndDate,
    ts: intent.toStartDate,
    te: intent.toEndDate,
    k: kindCodes[intent.operationKind],
    p: intent.phase === "PREPARED" ? "P" : "Y",
    c: intent.createdAt,
  };
  const value = JSON.stringify(encoded);
  if (value.length > 256) throw new Error("Date intent exceeds Liveblocks metadata limit.");
  return value;
}

/** Giải mã chuỗi yêu cầu đổi ngày. */
export function decodeDateIntent(raw: unknown): PendingDateChange | null {
  if (raw == null) return null;
  if (typeof raw !== "string" || raw.length > 256) throw new Error("Invalid date intent metadata.");
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("Invalid date intent metadata.");
  }
  if (!value || typeof value !== "object") throw new Error("Invalid date intent metadata.");
  const entry = value as Partial<EncodedIntent>;
  if (
    entry.v !== 1 ||
    typeof entry.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.id) ||
    typeof entry.a !== "string" ||
    !entry.a ||
    !entry.fs ||
    !isCalendarDate(entry.fs) ||
    !entry.fe ||
    !isCalendarDate(entry.fe) ||
    !entry.ts ||
    !isCalendarDate(entry.ts) ||
    !entry.te ||
    !isCalendarDate(entry.te) ||
    !entry.k ||
    !(entry.k in decodedKinds) ||
    (entry.p !== "P" && entry.p !== "Y") ||
    typeof entry.c !== "string" ||
    Number.isNaN(Date.parse(entry.c))
  ) {
    throw new Error("Invalid date intent metadata.");
  }
  return {
    version: 1,
    operationId: entry.id,
    actorUserId: entry.a,
    fromStartDate: entry.fs,
    fromEndDate: entry.fe,
    toStartDate: entry.ts,
    toEndDate: entry.te,
    operationKind: decodedKinds[entry.k as keyof typeof decodedKinds],
    phase: entry.p === "P" ? "PREPARED" : "YJS_APPLIED",
    createdAt: entry.c,
  };
}
