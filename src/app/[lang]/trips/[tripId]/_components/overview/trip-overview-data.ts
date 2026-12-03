import { calendarDateInZone } from "@/shared/format/date";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import { decimalToMinorUnits, minorUnitsToDecimalString } from "@/modules/expenses/domain/money";

export type TripCalendarState =
  | { status: "upcoming"; daysUntilStart: number }
  | { status: "ongoing"; daysUntilStart: 0; dayNumber: number; totalDays: number }
  | { status: "completed"; daysUntilStart: 0 };

/** Lời chào ở đầu trang tổng quan theo trạng thái chuyến đi. */
export function tripOverviewHeroCopy(status: TripCalendarState["status"], destination: string) {
  switch (status) {
    case "upcoming":
      return {
        greeting: "your trip is on the horizon.",
        fallback: `Plan together, explore ${destination}, and make the journey your own.`,
      };
    case "ongoing":
      return {
        greeting: "your journey is underway.",
        fallback: `Capture the stops and moments of your journey through ${destination}.`,
      };
    case "completed":
      return {
        greeting: "let's look back on your trip.",
        fallback: `Revisit the stops and memories your group made in ${destination}.`,
      };
  }
}

/** Lấy ngày hôm nay theo múi giờ Việt Nam. */
export function todayInHoChiMinh(now: Date = new Date()): string {
  return calendarDateInZone(now, "Asia/Ho_Chi_Minh");
}

/** Xác định chuyến đi sắp diễn ra, đang diễn ra hay đã xong. */
export function tripCalendarState(
  startDate: string,
  endDate: string,
  today: string,
): TripCalendarState {
  const start = startDate.slice(0, 10);
  const end = endDate.slice(0, 10);
  const current = today.slice(0, 10);
  if (current > end) return { status: "completed", daysUntilStart: 0 };
  if (current >= start) {
    /** Đổi ngày thành số thứ tự ngày để trừ cho nhau. */
    const day = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86_400_000;
    return {
      status: "ongoing",
      daysUntilStart: 0,
      dayNumber: day(current) - day(start) + 1,
      totalDays: day(end) - day(start) + 1,
    };
  }
  const daysUntilStart =
    (Date.parse(`${start}T00:00:00Z`) - Date.parse(`${current}T00:00:00Z`)) / 86_400_000;
  return { status: "upcoming", daysUntilStart };
}

export interface SpendingCategory {
  label: string;
  amount: string;
  percent: number;
}

export interface SpendingComposition {
  total: string;
  categories: SpendingCategory[];
}

/** Names for the two groups the composition creates itself; English by default. */
export interface SpendingLabels {
  uncategorized: string;
  otherCategories: string;
}

const ENGLISH_SPENDING_LABELS: SpendingLabels = {
  uncategorized: "Uncategorized",
  otherCategories: "Other categories",
};

/** Tính cơ cấu chi tiêu theo từng loại cho biểu đồ. */
export function spendingComposition(
  expenses: ReadonlyArray<Pick<ExpenseDto, "amount" | "category">>,
  currency: string,
  labels: SpendingLabels = ENGLISH_SPENDING_LABELS,
): SpendingComposition {
  const amounts = new Map<string, bigint>();
  for (const expense of expenses) {
    const label = expense.category?.trim() || labels.uncategorized;
    amounts.set(label, (amounts.get(label) ?? 0n) + decimalToMinorUnits(expense.amount, currency));
  }
  const sorted = [...amounts].sort((a, b) =>
    a[1] === b[1] ? a[0].localeCompare(b[0], "vi") : a[1] > b[1] ? -1 : 1,
  );
  const totalMinor = sorted.reduce((sum, [, amount]) => sum + amount, 0n);
  if (totalMinor === 0n) return { total: minorUnitsToDecimalString(0n, currency), categories: [] };

  const visible = sorted.slice(0, 3);
  const remaining = sorted.slice(3).reduce((sum, [, amount]) => sum + amount, 0n);
  if (remaining > 0n) visible.push([labels.otherCategories, remaining]);
  let allocatedPercent = 0;
  return {
    total: minorUnitsToDecimalString(totalMinor, currency),
    categories: visible.map(([label, amount], index) => {
      const percent =
        index === visible.length - 1
          ? Math.round((100 - allocatedPercent) * 100) / 100
          : Number((amount * 10_000n) / totalMinor) / 100;
      allocatedPercent += percent;
      return { label, amount: minorUnitsToDecimalString(amount, currency), percent };
    }),
  };
}
