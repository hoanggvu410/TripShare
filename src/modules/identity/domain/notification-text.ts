import type { NotificationDto } from "@/modules/identity/domain/notification";
import type { notificationMessages } from "@/modules/identity/domain/notification-messages";
import { formatMoney } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";

type NotificationText = (typeof notificationMessages)["en"];

/** Dựng câu của một thông báo theo ngôn ngữ người đọc. */
export function describeNotification(
  notification: NotificationDto,
  t: NotificationText,
  locale: Locale,
): string {
  const actor = notification.actorName ?? t.someone;
  const trip = notification.tripName ?? t.aTrip;
  switch (notification.type) {
    case "MEMBER_JOINED":
      return t.text.MEMBER_JOINED(actor, trip);
    case "EXPENSE_SPLIT_ADDED": {
      const { description, amount, currency } = notification.data;
      return t.text.EXPENSE_SPLIT_ADDED(
        actor,
        trip,
        description,
        formatMoney(locale, amount, currency),
      );
    }
    case "SETTLEMENT_MARKED_PAID": {
      const { amount, currency, by } = notification.data;
      const money = formatMoney(locale, amount, currency);
      return by === "payer"
        ? t.text.SETTLEMENT_PAID_BY_PAYER(actor, trip, money)
        : t.text.SETTLEMENT_PAID_BY_RECEIVER(actor, trip, money);
    }
    case "CHECKLIST_ASSIGNED":
      return t.text.CHECKLIST_ASSIGNED(actor, trip, notification.data.text);
    case "OWNERSHIP_TRANSFERRED":
      return t.text.OWNERSHIP_TRANSFERRED(trip);
    case "PUBLIC_PLAN_COMMENTED":
      return t.text.PUBLIC_PLAN_COMMENTED(actor, notification.data.planTitle);
    case "PUBLIC_PLAN_REMOVED":
      return t.text.PUBLIC_PLAN_REMOVED(notification.data.planTitle);
    case "POLL_CREATED":
      return t.text.POLL_CREATED(actor, trip, notification.data.question);
    case "PAYMENT_REMINDER": {
      const { amount, currency } = notification.data;
      return t.text.PAYMENT_REMINDER(actor, trip, formatMoney(locale, amount, currency));
    }
  }
}
