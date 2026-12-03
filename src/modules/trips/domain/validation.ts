import { z } from "zod";

import { isCalendarDate, parseCalendarDate } from "@/shared/calendar/calendar-date";
import { isCoverKey } from "@/shared/covers/catalog";

const nonEmptyText = z.string().trim().min(1);
const calendarDate = z.string().refine(isCalendarDate, "Use a valid YYYY-MM-DD calendar date.");
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/)
  .refine((value) => {
    try {
      new Intl.NumberFormat("en", { style: "currency", currency: value }).format(0);
      return true;
    } catch {
      return false;
    }
  }, "Use a supported ISO 4217 currency code.");

/** Kiểm tra ngày kết thúc không trước ngày bắt đầu. */
function validDateRange(input: { startDate?: string; endDate?: string }) {
  if (!input.startDate || !input.endDate) return true;
  return parseCalendarDate(input.startDate) <= parseCalendarDate(input.endDate);
}

export const createTripSchema = z
  .strictObject({
    name: nonEmptyText,
    description: z.string().trim().nullable().optional(),
    destination: nonEmptyText,
    startDate: calendarDate,
    endDate: calendarDate,
    currency: currency.default("VND"),
  })
  .refine(validDateRange, { message: "Start date must not be after end date." });

export const updateTripSchema = z
  .strictObject({
    name: nonEmptyText.optional(),
    description: z.string().trim().nullable().optional(),
    destination: nonEmptyText.optional(),
    startDate: calendarDate.optional(),
    endDate: calendarDate.optional(),
    currency: currency.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required." })
  .refine(validDateRange, { message: "Start date must not be after end date." });

export const updatePlanModeSchema = z.strictObject({ mode: z.enum(["VIEW", "EDIT"]) });
export const acceptInviteSchema = z.strictObject({ token: z.string().min(1) });
export const updateTripCoverSchema = z.strictObject({
  coverKey: z.string().refine(isCoverKey, "Choose a cover from the catalog.").nullable(),
});

export type CreateTripInput = z.input<typeof createTripSchema>;
export type ParsedCreateTripInput = z.output<typeof createTripSchema>;
export type UpdateTripInput = z.output<typeof updateTripSchema>;
export type UpdateTripCoverInput = z.output<typeof updateTripCoverSchema>;
