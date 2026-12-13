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

const VI_COMPACT_UNITS: ReadonlyArray<{ size: number; word: string }> = [
  { size: 1e9, word: "tỷ" },
  { size: 1e6, word: "triệu" },
  { size: 1e3, word: "nghìn" },
];

// Plan 40 K1.4 (K-D2): Intl's vi compact form ("1,2 Tr", "500 N") is not how people write money
// in Vietnamese, so spell the unit out: "1,2 triệu", "850 nghìn", "3,5 tỷ". A no-break space
// joins number and unit, as Intl does, so the pair never wraps.
/** Số rút gọn kiểu Việt: nghìn, triệu, tỷ, một chữ số thập phân. */
export function compactVietnameseNumber(value: number): string {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
  for (let index = 0; index < VI_COMPACT_UNITS.length; index += 1) {
    const unit = VI_COMPACT_UNITS[index];
    if (absolute < unit.size) continue;
    const rounded = Math.round((absolute / unit.size) * 10) / 10;
    // 999.960 rounds to "1.000 nghìn": show the next unit up instead.
    const bigger = VI_COMPACT_UNITS[index - 1];
    if (bigger && rounded * unit.size >= bigger.size) return `${sign}1\u00a0${bigger.word}`;
    return `${sign}${decimal.format(rounded)}\u00a0${unit.word}`;
  }
  return `${sign}${decimal.format(Math.round(absolute * 10) / 10)}`;
}
