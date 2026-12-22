import { formatDate } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";

/** Hiện ngày giờ địa phương "YYYY-MM-DDTHH:mm" theo ngôn ngữ người xem. */
export function formatLocalDateTime(locale: Locale, value: string): string {
  return `${formatDate(locale, value.slice(0, 10))} ${value.slice(11, 16)}`;
}
