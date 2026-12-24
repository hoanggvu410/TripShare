// Plan 40 K3: in-app notifications. The database stores a type plus ids and short snapshots; the
// browser builds the sentence in the reader's language (K-D5…K-D7).
import { z } from "zod";

export const NOTIFICATION_TYPES = [
  "MEMBER_JOINED",
  "EXPENSE_SPLIT_ADDED",
  "SETTLEMENT_MARKED_PAID",
  "CHECKLIST_ASSIGNED",
  "OWNERSHIP_TRANSFERRED",
  "PUBLIC_PLAN_COMMENTED",
  "POLL_CREATED",
  "PAYMENT_REMINDER",
  "PUBLIC_PLAN_REMOVED",
] as const;

export type NotificationKind = (typeof NOTIFICATION_TYPES)[number];

/** Longest snapshot of a free-text field (expense description, checklist text, plan title). */
export const NOTIFICATION_SNIPPET_MAX = 80;
/** One page of the notification list. */
export const NOTIFICATION_PAGE_SIZE = 20;
/** Read notifications older than this are removed the next time the person gets a new one. */
export const NOTIFICATION_RETENTION_DAYS = 90;

const id = z.string().min(1).max(64);
const snippet = z.string().max(NOTIFICATION_SNIPPET_MAX);
const amount = z.string().regex(/^\d+(\.\d+)?$/);
const currency = z.string().regex(/^[A-Z]{3}$/);

const dataSchemas = {
  MEMBER_JOINED: z.strictObject({}),
  EXPENSE_SPLIT_ADDED: z.strictObject({ expenseId: id, description: snippet, amount, currency }),
  // `by` says which side marked it: the payer ("I paid you") or the receiver ("I got it").
  SETTLEMENT_MARKED_PAID: z.strictObject({ amount, currency, by: z.enum(["payer", "receiver"]) }),
  CHECKLIST_ASSIGNED: z.strictObject({ itemId: id, text: snippet }),
  OWNERSHIP_TRANSFERRED: z.strictObject({}),
  PUBLIC_PLAN_COMMENTED: z.strictObject({ publicPlanId: id, planTitle: snippet }),
  // Plan 41 L4: a member started a poll in the trip.
  POLL_CREATED: z.strictObject({ pollId: id, question: snippet }),
  // Plan 41 L8: the member you owe asks you to pay the suggested transfer.
  PAYMENT_REMINDER: z.strictObject({ amount, currency }),
  // Plan 41 L14c: an admin removed your public plan after reports; no actor is shown.
  PUBLIC_PLAN_REMOVED: z.strictObject({ publicPlanId: id, planTitle: snippet }),
} satisfies Record<NotificationKind, z.ZodType>;

export type NotificationData<K extends NotificationKind = NotificationKind> = z.infer<
  (typeof dataSchemas)[K]
>;

/** One notification as the API returns it. */
export type NotificationDto = {
  [K in NotificationKind]: {
    id: string;
    type: K;
    tripId: string | null;
    /** The trip's current name; null for a notification without a trip. */
    tripName: string | null;
    /** The person who did it; null once their account is deleted. */
    actorName: string | null;
    data: NotificationData<K>;
    read: boolean;
    createdAt: string;
  };
}[NotificationKind];

export interface NotificationPageDto {
  items: NotificationDto[];
  nextCursor: string | null;
  unreadCount: number;
}

export interface UnreadCountDto {
  unreadCount: number;
}

/** Cắt chữ dài về đoạn ngắn để lưu trong thông báo. */
export function notificationSnippet(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= NOTIFICATION_SNIPPET_MAX) return clean;
  return `${clean.slice(0, NOTIFICATION_SNIPPET_MAX - 1).trimEnd()}…`;
}

/** Kiểm tra data của một loại thông báo; sai thì trả null. */
export function parseNotificationData<K extends NotificationKind>(
  type: K,
  data: unknown,
): NotificationData<K> | null {
  const result = dataSchemas[type].safeParse(data);
  return result.success ? (result.data as NotificationData<K>) : null;
}

/** Trang cần mở khi bấm vào một thông báo. */
export function notificationHref(notification: NotificationDto): string {
  const trip = notification.tripId ? `/trips/${encodeURIComponent(notification.tripId)}` : null;
  switch (notification.type) {
    case "PUBLIC_PLAN_COMMENTED":
      return `/plans/${encodeURIComponent(notification.data.publicPlanId)}#comments-heading`;
    case "MEMBER_JOINED":
      return trip ? `${trip}/members` : "/trips";
    case "EXPENSE_SPLIT_ADDED":
    case "SETTLEMENT_MARKED_PAID":
    case "PAYMENT_REMINDER":
      return trip ? `${trip}/expenses` : "/trips";
    case "POLL_CREATED":
      return trip ? `${trip}#trip-polls-heading` : "/trips";
    case "CHECKLIST_ASSIGNED":
    case "OWNERSHIP_TRANSFERRED":
    case "PUBLIC_PLAN_REMOVED":
      return trip ?? "/trips";
  }
}

/** Body of POST /api/v1/notifications/read: some ids, or everything. */
export const markNotificationsReadSchema = z.union([
  z.strictObject({
    ids: z
      .array(id)
      .min(1)
      .max(NOTIFICATION_PAGE_SIZE * 5),
  }),
  z.strictObject({ all: z.literal(true) }),
]);

export type MarkNotificationsReadInput = z.infer<typeof markNotificationsReadSchema>;
