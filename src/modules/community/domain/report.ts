// Plan 41 L14: reports of public plans and their comments.
import { z } from "zod";

export const REPORT_REASONS = ["spam", "offensive", "misleading", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 500;

export const createReportSchema = z.strictObject({
  /** Omitted: the report is about the plan itself. */
  commentId: z.string().min(1).max(64).optional(),
  reason: z.enum(REPORT_REASONS),
  note: z
    .string()
    .trim()
    .max(REPORT_NOTE_MAX)
    .optional()
    .transform((value) => value || undefined),
});

export type CreateReportInput = z.output<typeof createReportSchema>;

export interface ReportDto {
  reported: true;
}
