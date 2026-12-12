// Receipt scan (2026-12-13): a photo of a receipt is read by the AI provider and turned into
// suggested expense fields. Nothing is stored; the person reviews the fields before saving.
import { z } from "zod";

/** Category presets shown in the expense form; the AI picks one of these or none. */
export const EXPENSE_CATEGORY_PRESETS = [
  "Food",
  "Stay",
  "Transport",
  "Activities",
  "Shopping",
] as const;
export type ExpenseCategoryPreset = (typeof EXPENSE_CATEGORY_PRESETS)[number];

/** Longest merchant/description text suggested from a receipt. */
export const RECEIPT_DESCRIPTION_MAX = 80;

/** What the scan route returns. The image itself is never stored or echoed. */
export interface ReceiptScanDto {
  /** Decimal text in the receipt's currency, rounded to that currency's precision. */
  amount: string | null;
  /** ISO 4217 code read from the receipt; `null` when the receipt does not show one. */
  receiptCurrency: string | null;
  /** False when the receipt shows a currency other than the Trip's: the amount is not filled in. */
  currencyMatches: boolean;
  description: string | null;
  /** YYYY-MM-DD as printed on the receipt. */
  date: string | null;
  category: ExpenseCategoryPreset | null;
}

export const RECEIPT_SCAN_ERRORS = {
  RECEIPT_IMAGE_INVALID: {
    code: "RECEIPT_IMAGE_INVALID",
    message: "Use a JPEG or WebP photo of the receipt.",
    status: 422,
  },
  RECEIPT_UNREADABLE: {
    code: "RECEIPT_UNREADABLE",
    message: "The receipt could not be read. Try a sharper photo or fill the fields in yourself.",
    status: 422,
  },
} as const;

const DECIMAL = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CURRENCY = /^[A-Z]{3}$/;

/** Lấy số chữ số thập phân của một loại tiền theo Intl, hoặc null nếu không hợp lệ. */
export function knownCurrencyFractionDigits(currency: string): number | null {
  if (!CURRENCY.test(currency)) return null;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits as number;
  } catch {
    return null;
  }
}

/** Chuẩn hoá số tiền AI đọc được thành chuỗi thập phân dương, hoặc null. */
export function normalizeReceiptAmount(value: unknown, fractionDigits: number): string | null {
  const text =
    typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : "";
  if (!DECIMAL.test(text)) return null;
  const number = Number(text);
  if (!(number > 0) || number >= 1e15) return null;
  const rounded = number.toFixed(fractionDigits);
  return Number(rounded) > 0 ? rounded : null;
}

/** Kiểm tra chuỗi YYYY-MM-DD là một ngày có thật. */
export function normalizeReceiptDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = ISO_DATE.exec(value.trim());
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day) ||
    Number(year) < 2000
  ) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

/** Rút gọn mô tả AI đọc được, bỏ khoảng trắng thừa. */
function normalizeDescription(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return Array.from(text).slice(0, RECEIPT_DESCRIPTION_MAX).join("").trim();
}

/** Lấy loại chi phí nếu khớp một loại có sẵn. */
function normalizeCategory(value: unknown): ExpenseCategoryPreset | null {
  return EXPENSE_CATEGORY_PRESETS.find((preset) => preset === value) ?? null;
}

const aiReceiptSchema = z.object({
  amount: z.unknown(),
  currency: z.unknown(),
  description: z.unknown(),
  date: z.unknown(),
  category: z.unknown(),
});

export type ParsedAiReceipt =
  { ok: true; receipt: ReceiptScanDto; readable: boolean } | { ok: false; issue: string };

/**
 * Checks the AI reply. A reply that is not an object with the five keys is an `issue` (the caller
 * may ask once more); a field the AI got wrong only becomes `null`. `readable` is false when no
 * field could be used at all.
 */
/** Kiểm tra và chuẩn hoá câu trả lời AI về hoá đơn. */
export function parseAiReceipt(value: unknown, tripCurrency: string): ParsedAiReceipt {
  const parsed = aiReceiptSchema.safeParse(value);
  if (!parsed.success || value === null || typeof value !== "object") {
    return {
      ok: false,
      issue:
        "(root): reply with one JSON object with amount, currency, description, date, category.",
    };
  }
  const reply = parsed.data;
  const currencyText =
    typeof reply.currency === "string" ? reply.currency.trim().toUpperCase() : "";
  const receiptCurrency = knownCurrencyFractionDigits(currencyText) === null ? null : currencyText;
  const currency = receiptCurrency ?? tripCurrency;
  const amount = normalizeReceiptAmount(reply.amount, knownCurrencyFractionDigits(currency) ?? 2);
  const receipt: ReceiptScanDto = {
    amount,
    receiptCurrency,
    currencyMatches: receiptCurrency === null || receiptCurrency === tripCurrency,
    description: normalizeDescription(reply.description),
    date: normalizeReceiptDate(reply.date),
    category: normalizeCategory(reply.category),
  };
  const readable = receipt.amount !== null || receipt.description !== null || receipt.date !== null;
  return { ok: true, receipt, readable };
}
