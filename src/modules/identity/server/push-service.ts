// Plan 41 L16: web push. `notify` writes notifications inside the event's transaction; the pushes go
// out after the response (Next `after`), only for notifications that were really committed.
import "server-only";

import webpush from "web-push";
import { after } from "next/server";

import { UserStatus } from "@/generated/prisma/client";
import type { NotificationDto } from "@/modules/identity/domain/notification";
import { parseNotificationData } from "@/modules/identity/domain/notification";
import {
  buildPushPayload,
  PUSH_SUBSCRIPTIONS_PER_USER,
  PUSH_TTL_SECONDS,
  type PushConfigDto,
  type PushSubscriptionInput,
} from "@/modules/identity/domain/push";
import { prisma } from "@/shared/db";
import { getPushEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import type { Locale } from "@/shared/i18n/locales";

const PUSH_TIMEOUT_MS = 5_000;

/** Khóa công khai VAPID để trình duyệt đăng ký push; null khi chưa cấu hình. */
export function getPushConfig(): PushConfigDto {
  return { publicKey: getPushEnvironment()?.publicKey ?? null };
}

/** Kiểm tra tài khoản đang hoạt động trước khi lưu hoặc xóa đăng ký push. */
async function requireActive(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  if (!user || user.status !== UserStatus.ACTIVE)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
}

/**
 * Lưu đăng ký push của một trình duyệt cho người đang đăng nhập. Endpoint đã có (người khác từng
 * đăng nhập trên trình duyệt này) chuyển sang người hiện tại. Mỗi người giữ tối đa 10 thiết bị.
 */
export async function savePushSubscription(
  userId: string,
  input: PushSubscriptionInput,
): Promise<void> {
  await requireActive(userId);
  if (!getPushEnvironment())
    throw new AppError({
      code: "PUSH_NOT_CONFIGURED",
      message: "Push notifications are not set up.",
      status: 503,
    });
  const fields = {
    userId,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    locale: input.locale,
  };
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...fields },
    update: { ...fields, createdAt: new Date() },
  });
  const extra = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: PUSH_SUBSCRIPTIONS_PER_USER,
    select: { id: true },
  });
  if (extra.length)
    await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
}

/** Xóa đăng ký push của một trình duyệt (chỉ của chính người đó). */
export async function deletePushSubscription(userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

/** Hẹn gửi push sau khi trả phản hồi; ngoài một request (script, test) thì không gửi. */
export function schedulePush(notificationIds: readonly string[]): void {
  if (!notificationIds.length || !getPushEnvironment()) return;
  const ids = [...notificationIds];
  try {
    after(() => sendPushNotifications(ids));
  } catch {
    // No request scope: nothing to wait for the push, so none is sent.
  }
}

/** Mã lỗi HTTP của push service: 404/410 nghĩa là đăng ký đã hết hạn. */
function statusOf(error: unknown): number | null {
  return typeof error === "object" && error !== null && "statusCode" in error
    ? Number((error as { statusCode: unknown }).statusCode)
    : null;
}

/**
 * Gửi push cho các thông báo đã ghi (bỏ qua thông báo không còn, ví dụ transaction đã rollback,
 * hoặc đã đọc). Đăng ký hết hạn bị xóa. Không bao giờ ném lỗi.
 */
export async function sendPushNotifications(notificationIds: readonly string[]): Promise<void> {
  const env = getPushEnvironment();
  if (!env || !notificationIds.length) return;
  try {
    const rows = await prisma.notification.findMany({
      where: {
        id: { in: [...notificationIds] },
        readAt: null,
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        id: true,
        userId: true,
        type: true,
        tripId: true,
        data: true,
        createdAt: true,
        trip: { select: { name: true } },
        actor: { select: { name: true, status: true } },
      },
    });
    if (!rows.length) return;
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: { in: [...new Set(rows.map((row) => row.userId))] } },
    });
    if (!subscriptions.length) return;
    const expired = new Set<string>();
    const delivered = new Set<string>();
    const sends: Array<Promise<void>> = [];
    for (const row of rows) {
      const data = parseNotificationData(row.type, row.data);
      if (!data) continue;
      const notification = {
        id: row.id,
        type: row.type,
        tripId: row.tripId,
        tripName: row.trip?.name ?? null,
        actorName: row.actor?.status === UserStatus.DELETED ? null : (row.actor?.name ?? null),
        data,
        read: false,
        createdAt: row.createdAt.toISOString(),
      } as NotificationDto;
      for (const subscription of subscriptions) {
        if (subscription.userId !== row.userId) continue;
        const payload = buildPushPayload(notification, subscription.locale as Locale);
        sends.push(
          webpush
            .sendNotification(
              {
                endpoint: subscription.endpoint,
                keys: { p256dh: subscription.p256dh, auth: subscription.auth },
              },
              JSON.stringify(payload),
              {
                TTL: PUSH_TTL_SECONDS,
                urgency: "normal",
                timeout: PUSH_TIMEOUT_MS,
                vapidDetails: env,
              },
            )
            .then(
              () => {
                delivered.add(subscription.id);
              },
              (error: unknown) => {
                const status = statusOf(error);
                if (status === 404 || status === 410) expired.add(subscription.id);
                // The endpoint names a device: never log it.
                else
                  logUnexpectedError(new Error(`Web push failed (${status ?? "network"})`), {
                    route: "web-push",
                  });
              },
            ),
        );
      }
    }
    await Promise.all(sends);
    if (expired.size)
      await prisma.pushSubscription.deleteMany({ where: { id: { in: [...expired] } } });
    const ok = [...delivered].filter((id) => !expired.has(id));
    if (ok.length)
      await prisma.pushSubscription.updateMany({
        where: { id: { in: ok } },
        data: { lastSuccessAt: new Date() },
      });
  } catch (error) {
    logUnexpectedError(error, { route: "web-push" });
  }
}
