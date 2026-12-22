// Plan 41 L6: the trip's activity log. Each row is a type, the person who did it and a small
// snapshot, so a line still reads after the expense is deleted or the person left. The browser
// builds the sentence in the reader's language, like notifications (K-D5).
import { z } from "zod";

import { BOOKING_KINDS } from "@/modules/trips/domain/booking";

export const ACTIVITY_TYPES = [
  "TRIP_CREATED",
  "MEMBER_JOINED",
  "MEMBER_LEFT",
  "MEMBER_REMOVED",
  "EXPENSE_ADDED",
  "EXPENSE_DELETED",
  "PAYMENT_MARKED",
  "POLL_CREATED",
  "BOOKING_ADDED",
  "PLACE_ADDED",
] as const;

export type ActivityKind = (typeof ACTIVITY_TYPES)[number];

/** Longest snapshot of a free-text field. */
export const ACTIVITY_SNIPPET_MAX = 80;
/** One page of the log. */
export const ACTIVITY_PAGE_SIZE = 20;

const id = z.string().min(1).max(64);
const snippet = z.string().max(ACTIVITY_SNIPPET_MAX);
const amount = z.string().regex(/^\d+(\.\d+)?$/);
const currency = z.string().regex(/^[A-Z]{3}$/);

const dataSchemas = {
  TRIP_CREATED: z.strictObject({}),
  MEMBER_JOINED: z.strictObject({}),
  MEMBER_LEFT: z.strictObject({}),
  // People are stored by id and named when read, so a deleted account leaves no name behind.
  MEMBER_REMOVED: z.strictObject({ userId: id }),
  EXPENSE_ADDED: z.strictObject({ expenseId: id, description: snippet, amount, currency }),
  EXPENSE_DELETED: z.strictObject({ description: snippet, amount, currency }),
  PAYMENT_MARKED: z.strictObject({ fromUserId: id, toUserId: id, amount, currency }),
  POLL_CREATED: z.strictObject({ pollId: id, question: snippet }),
  BOOKING_ADDED: z.strictObject({ bookingId: id, title: snippet, kind: z.enum(BOOKING_KINDS) }),
  PLACE_ADDED: z.strictObject({ placeId: id, name: snippet }),
} satisfies Record<ActivityKind, z.ZodType>;

export type ActivityData<K extends ActivityKind = ActivityKind> = z.infer<(typeof dataSchemas)[K]>;

/** What a service passes to `recordTripActivity`. */
export type ActivityInput = {
  [K in ActivityKind]: { tripId: string; actorId: string | null; type: K; data: ActivityData<K> };
}[ActivityKind];

/** One line of the log as the API returns it. */
export type ActivityDto = {
  [K in ActivityKind]: {
    id: string;
    type: K;
    actorId: string | null;
    /** Trip nickname or account name; null once the account is deleted. */
    actorName: string | null;
    actorImage: string | null;
    data: ActivityData<K>;
    createdAt: string;
  };
}[ActivityKind];

export interface ActivityPage {
  items: ActivityDto[];
  /** Id of the last line: pass as `cursor` to read the next (older) page; null at the end. */
  nextCursor: string | null;
  /** Names of the people the lines mention by id; a deleted account is missing. */
  people: Record<string, string>;
}

/** Rút gọn chữ tự do thành một dòng ngắn để lưu vào nhật ký. */
export function activitySnippet(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= ACTIVITY_SNIPPET_MAX) return clean;
  return `${clean.slice(0, ACTIVITY_SNIPPET_MAX - 1).trimEnd()}…`;
}

/** Kiểm tra data của một loại hoạt động; sai thì trả null. */
export function parseActivityData<K extends ActivityKind>(
  type: K,
  data: unknown,
): ActivityData<K> | null {
  const result = dataSchemas[type].safeParse(data);
  return result.success ? (result.data as ActivityData<K>) : null;
}

/** Kiểm tra chuỗi là một loại hoạt động đã biết. */
export function isActivityKind(value: string): value is ActivityKind {
  return (ACTIVITY_TYPES as readonly string[]).includes(value);
}
