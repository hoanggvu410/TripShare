import type { ActivityDto } from "@/modules/trips/domain/activity";
import type { tripsMessages } from "@/modules/trips/ui/messages";
import { formatMoney } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";

type ActivityText = (typeof tripsMessages)["en"]["activity"];

/** Dựng câu của một dòng nhật ký theo ngôn ngữ người đọc. */
export function describeActivity(
  item: ActivityDto,
  people: Readonly<Record<string, string>>,
  t: ActivityText,
  locale: Locale,
): string {
  const actor = item.actorName || t.someone;
  const person = (userId: string) => people[userId] || t.aFormerMember;
  switch (item.type) {
    case "TRIP_CREATED":
    case "MEMBER_JOINED":
    case "MEMBER_LEFT":
      return t.text[item.type](actor);
    case "MEMBER_REMOVED":
      return t.text.MEMBER_REMOVED(actor, person(item.data.userId));
    case "EXPENSE_ADDED":
    case "EXPENSE_DELETED": {
      const { description, amount, currency } = item.data;
      return t.text[item.type](actor, description, formatMoney(locale, amount, currency));
    }
    case "PAYMENT_MARKED": {
      const { fromUserId, toUserId, amount, currency } = item.data;
      return t.text.PAYMENT_MARKED(
        actor,
        person(fromUserId),
        person(toUserId),
        formatMoney(locale, amount, currency),
      );
    }
    case "POLL_CREATED":
      return t.text.POLL_CREATED(actor, item.data.question);
    case "BOOKING_ADDED":
      return t.text.BOOKING_ADDED(actor, item.data.title);
    case "PLACE_ADDED":
      return t.text.PLACE_ADDED(actor, item.data.name);
  }
}
