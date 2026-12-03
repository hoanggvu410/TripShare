/**
 * Plan 38 I2: 24-hour start times typed as text. `type="time"` follows the browser's locale and
 * can show AM/PM, so the Plan uses a text field and these pure helpers instead.
 *
 * The stored format is `HH:mm`, the same pattern the collaboration validator enforces.
 */
export const PLAN_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ParsedPlanTime = { ok: true; time: string | null } | { ok: false };

/** Thêm số 0 cho đủ hai chữ số. */
const pad = (value: number) => String(value).padStart(2, "0");

/** Tạo giờ hợp lệ từ giờ và phút. */
function toTime(hours: number, minutes: number): ParsedPlanTime {
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return { ok: false };
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return { ok: false };
  return { ok: true, time: `${pad(hours)}:${pad(minutes)}` };
}

/**
 * Reads what a person typed into the time field:
 * `7` → `07:00`, `730` → `07:30`, `7:5` → `07:05`, `1930` → `19:30`, `19.30` → `19:30`.
 * Empty text means "no time" (`time: null`). Anything else, such as `2400` or `7:75`, is not ok.
 */
/** Đọc giờ người dùng gõ vào. */
export function parsePlanTime(input: string): ParsedPlanTime {
  const text = input.trim();
  if (!text) return { ok: true, time: null };

  const separated = /^(\d{1,2})[:.](\d{0,2})$/.exec(text);
  if (separated) {
    const [, hours, minutes] = separated;
    return toTime(Number(hours), minutes ? Number(minutes) : 0);
  }

  if (!/^\d{1,4}$/.test(text)) return { ok: false };
  if (text.length <= 2) return toTime(Number(text), 0);
  // Three or four digits: the last two are the minutes (`730`, `1930`).
  return toTime(Number(text.slice(0, -2)), Number(text.slice(-2)));
}

/**
 * Shapes the text while it is typed: only digits and one ":" are kept, and three or four digits
 * without a ":" get one before the last two (`730` → `7:30`, `1930` → `19:30`). This lets phone
 * number pads, which have no ":" key, still produce a time.
 */
/** Tự định dạng giờ khi đang gõ. */
export function formatPlanTimeInput(raw: string): string {
  const cleaned = raw.replace(/\./g, ":").replace(/[^\d:]/g, "");
  // A ":" the person typed stays where it is (`7:5`) while both sides fit in two digits.
  const typed = /^(\d{0,2}):(\d{0,2})$/.exec(cleaned);
  if (typed) return `${typed[1]}:${typed[2]}`;
  // Otherwise the ":" is re-placed, so typing on after an inserted one keeps flowing:
  // `1:930` (the fourth digit of `1930`) becomes `19:30`.
  const digits = cleaned.replace(/:/g, "").slice(0, 4);
  return digits.length >= 3 ? `${digits.slice(0, -2)}:${digits.slice(-2)}` : digits;
}
