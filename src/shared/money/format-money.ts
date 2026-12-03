import { INTL_LOCALE, type Locale } from "@/shared/i18n/locales";

// UI-01 D2: en-US digit grouping to match the English UI; decimal-safe (BigInt on the string).
// Plan 39 §4.1: vi uses vi-VN grouping, so "1.234.567" with a decimal comma ("1.234,50").
/** Định dạng số tiền theo ngôn ngữ. */
export function formatAmount(amount: string, locale: Locale = "en"): string {
  const negative = amount.startsWith("-");
  const [whole, fraction] = (negative ? amount.slice(1) : amount).split(".");
  const grouped = new Intl.NumberFormat(INTL_LOCALE[locale]).format(BigInt(whole || "0"));
  const decimal = locale === "vi" ? "," : ".";
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `${decimal}${fraction}`}`;
}

/** Ký hiệu của loại tiền. */
export function currencyLabel(currency: string): string {
  return currency === "VND" ? "₫" : currency;
}

/** Định dạng số tiền kèm ký hiệu. */
export function formatMoney(amount: string, currency: string, locale: Locale = "en"): string {
  return `${formatAmount(amount, locale)} ${currencyLabel(currency)}`;
}

/** Minor-unit digits for display math in the browser (VND/JPY 0, USD/EUR 2). Never throws. */
/** Số chữ số thập phân của loại tiền. */
export function currencyFractionDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}
