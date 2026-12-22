// Plan 41 L7: the owner copies their own trip (places, plan, checklist, budget) to new dates.
import { z } from "zod";

import { isCalendarDate } from "@/shared/calendar/calendar-date";

export const DUPLICATE_TRIP_NAME_MAX = 200;

export const duplicateTripSchema = z.strictObject({
  startDate: z.string().refine(isCalendarDate, "Use a valid YYYY-MM-DD calendar date."),
  name: z.string().trim().min(1).max(DUPLICATE_TRIP_NAME_MAX).optional(),
});

export type DuplicateTripInput = z.output<typeof duplicateTripSchema>;

export interface DuplicateTripDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}
