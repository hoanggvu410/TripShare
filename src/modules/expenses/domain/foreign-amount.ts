// Plan 41 L17: an Expense paid in another currency. The Expense amount stays in the trip currency
// (splits, settlement, budget and charts use it unchanged); the original amount, its currency and
// the rate used are kept beside it. Pure: the browser and the server convert with the same code,
// so the amount the form shows is the amount the server accepts.
import { z } from "zod";

/** Most likely currencies for trips from Vietnam, shown first in the picker. */
export const FOREIGN_CURRENCIES = [
  "USD",
  "EUR",
  "JPY",
  "KRW",
  "CNY",
  "THB",
  "SGD",
  "MYR",
  "IDR",
  "PHP",
  "TWD",
  "HKD",
  "LAK",
  "KHR",
  "AUD",
  "GBP",
  "CHF",
  "CAD",
  "VND",
] as const;

/** Most digits a stored rate keeps after the decimal point (database DECIMAL(30,14)). */
export const RATE_MAX_FRACTION_DIGITS = 14;
/** Significant digits kept from a provider rate. */
const RATE_SIGNIFICANT_DIGITS = 10;
const MAX_RATE_INTEGER_DIGITS = 12;

const DECIMAL = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const CODE = /^[A-Z]{3}$/;

/**
 * ISO 4217 codes the runtime knows. Intl formats any well-formed code ("QQQ"), so validity is
 * checked against this list; null where the runtime cannot list them (then only the shape counts).
 */
const KNOWN_CURRENCIES: ReadonlySet<string> | null =
  typeof Intl.supportedValuesOf === "function" ? new Set(Intl.supportedValuesOf("currency")) : null;

/** Số chữ số thập phân của một mã tiền tệ ISO 4217; null khi mã không hợp lệ. */
export function foreignCurrencyDigits(currency: string): number | null {
  if (!CODE.test(currency)) return null;
  if (KNOWN_CURRENCIES && !KNOWN_CURRENCIES.has(currency)) return null;
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? null
    );
  } catch {
    return null;
  }
}

export const foreignAmountSchema = z.strictObject({
  amount: z.string().regex(DECIMAL),
  currency: z
    .string()
    .regex(CODE)
    .refine((code) => foreignCurrencyDigits(code) !== null, "Use an ISO 4217 currency code."),
  rate: z.string().regex(DECIMAL),
});

export type ForeignAmount = z.output<typeof foreignAmountSchema>;

/** Tách một số thập phân thành phần nguyên BigInt và số chữ số sau dấu phẩy. */
function parseDecimal(value: string): { digits: bigint; scale: number } | null {
  if (!DECIMAL.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return { digits: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

/** Kiểm tra số tiền gốc có quá số chữ số thập phân của loại tiền hay không. */
export function foreignAmountFits(amount: string, currency: string): boolean {
  const digits = foreignCurrencyDigits(currency);
  const parsed = parseDecimal(amount);
  if (digits === null || !parsed || parsed.digits === 0n) return false;
  const [whole] = amount.split(".");
  return parsed.scale <= Math.min(digits, 4) && whole.length <= 16;
}

/** Kiểm tra tỷ giá là số dương trong giới hạn lưu trữ. */
export function rateFits(rate: string): boolean {
  const parsed = parseDecimal(rate);
  if (!parsed || parsed.digits === 0n) return false;
  const [whole] = rate.split(".");
  return parsed.scale <= RATE_MAX_FRACTION_DIGITS && whole.length <= MAX_RATE_INTEGER_DIGITS;
}

/**
 * Đổi số tiền gốc sang tiền của chuyến: amount × rate, làm tròn nửa lên tới `tripDigits` chữ số.
 * Trả null khi đầu vào sai hoặc kết quả bằng 0.
 */
export function convertForeignAmount(
  amount: string,
  rate: string,
  tripDigits: number,
): string | null {
  const a = parseDecimal(amount);
  const r = parseDecimal(rate);
  if (!a || !r) return null;
  const product = a.digits * r.digits;
  const scale = a.scale + r.scale;
  let minor: bigint;
  if (scale > tripDigits) {
    const divisor = 10n ** BigInt(scale - tripDigits);
    minor = (product + divisor / 2n) / divisor;
  } else {
    minor = product * 10n ** BigInt(tripDigits - scale);
  }
  if (minor === 0n) return null;
  if (tripDigits === 0) return minor.toString();
  const text = minor.toString().padStart(tripDigits + 1, "0");
  return `${text.slice(0, -tripDigits)}.${text.slice(-tripDigits)}`;
}

/**
 * Chiều ngược của convertForeignAmount: số tiền chuyến ÷ tỷ giá, làm tròn nửa lên tới `digits`
 * chữ số của loại tiền đã trả. Dùng để gợi ý số ngoại tệ cho một khoản chuyển đã biết.
 */
export function foreignAmountFor(tripAmount: string, rate: string, digits: number): string | null {
  const a = parseDecimal(tripAmount);
  const r = parseDecimal(rate);
  if (!a || !r || r.digits === 0n || digits < 0) return null;
  const numerator = a.digits * 10n ** BigInt(r.scale + digits);
  const denominator = r.digits * 10n ** BigInt(a.scale);
  const minor = (2n * numerator + denominator) / (2n * denominator);
  if (minor === 0n) return null;
  if (digits === 0) return minor.toString();
  const text = minor.toString().padStart(digits + 1, "0");
  return `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/** Số tiền gốc của một khoản thanh toán đã trả bằng ngoại tệ (không cần tỷ giá). */
export const paidInSchema = foreignAmountSchema.omit({ rate: true });
export type PaidIn = z.output<typeof paidInSchema>;

/** Đổi tỷ giá dạng số của nhà cung cấp thành chuỗi thập phân 10 chữ số có nghĩa; null nếu sai. */
export function normalizeRate(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const magnitude = Math.floor(Math.log10(value)) + 1;
  const decimals = Math.min(
    RATE_MAX_FRACTION_DIGITS,
    Math.max(0, RATE_SIGNIFICANT_DIGITS - magnitude),
  );
  const fixed = value.toFixed(decimals);
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return rateFits(trimmed) ? trimmed : null;
}

/** GET /api/v1/trips/[tripId]/exchange-rate?from=: one unit of `from` in the trip currency. */
export interface ExchangeRateDto {
  from: string;
  to: string;
  rate: string;
  /** ISO instant the provider last updated its rates. */
  updatedAt: string | null;
}

/** Tỷ giá rút gọn để hiển thị (≥ 100: số nguyên, ≥ 1: 2 chữ số, nhỏ hơn: 4 chữ số có nghĩa). */
export function displayRate(rate: string): string {
  const value = Number(rate);
  if (!Number.isFinite(value) || value <= 0) return rate;
  const decimals =
    value >= 100
      ? 0
      : value >= 1
        ? 2
        : Math.min(RATE_MAX_FRACTION_DIGITS, 3 - Math.floor(Math.log10(value)));
  const fixed = value.toFixed(decimals);
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

/** Loại tiền mặc định khi bật "trả bằng ngoại tệ": USD cho chuyến tính bằng VND, còn lại VND. */
export function defaultForeignCurrency(tripCurrency: string): string {
  return tripCurrency === "VND" ? "USD" : "VND";
}
