// Plan 41 L16: web push. A notification that is written for someone is also pushed to every browser
// they turned push on for, in that browser's language. The text is the bell's sentence.
import { z } from "zod";

import { type NotificationDto, notificationHref } from "@/modules/identity/domain/notification";
import { notificationMessages } from "@/modules/identity/domain/notification-messages";
import { describeNotification } from "@/modules/identity/domain/notification-text";
import type { Locale } from "@/shared/i18n/locales";

/** Most browsers one account keeps push on for; the oldest goes first. */
export const PUSH_SUBSCRIPTIONS_PER_USER = 10;
/** How long a push service keeps trying to deliver one push. */
export const PUSH_TTL_SECONDS = 12 * 60 * 60;

const base64url = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+=*$/);

const endpoint = z
  .string()
  .max(1024)
  .refine((value) => {
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Use an https push endpoint.");

/** Body of POST /api/v1/push/subscriptions: PushSubscription.toJSON() plus the page language. */
export const pushSubscriptionSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: base64url(40, 128), auth: base64url(8, 64) }),
  locale: z.enum(["en", "vi"]),
});

/** Body of DELETE /api/v1/push/subscriptions. */
export const pushUnsubscribeSchema = z.object({ endpoint });

export type PushSubscriptionInput = z.output<typeof pushSubscriptionSchema>;

/** GET /api/v1/push/config: the VAPID public key, or null while push is not set up. */
export interface PushConfigDto {
  publicKey: string | null;
}

/** What public/sw.js shows for one push. */
export interface PushPayload {
  title: string;
  body: string;
  /** Same-origin path to open on click. */
  url: string;
  /** One notification per tag on the device: a repeat replaces the old one. */
  tag: string;
}

/** Dựng nội dung push của một thông báo theo ngôn ngữ của thiết bị. */
export function buildPushPayload(notification: NotificationDto, locale: Locale): PushPayload {
  const t = notificationMessages[locale];
  return {
    title: notification.tripName ?? "TripShare",
    body: describeNotification(notification, t, locale),
    url: notificationHref(notification),
    tag: `tripshare-${notification.id}`,
  };
}
