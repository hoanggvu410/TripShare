// Plan 41 L14: reports of public plans and their comments.
import { z } from "zod";

export const REPORT_REASONS = ["spam", "offensive", "misleading", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 500;

export const createReportSchema = z
  .strictObject({
    /** Both omitted: the report is about the plan itself. */
    commentId: z.string().min(1).max(64).optional(),
    /** One public photo, named by its public URL: public pages never carry photo ids. */
    photoUrl: z.string().min(1).max(2048).optional(),
    reason: z.enum(REPORT_REASONS),
    note: z
      .string()
      .trim()
      .max(REPORT_NOTE_MAX)
      .optional()
      .transform((value) => value || undefined),
  })
  .refine((input) => !(input.commentId && input.photoUrl), {
    message: "Report a comment or a photo, not both.",
  });

export type CreateReportInput = z.output<typeof createReportSchema>;

export interface ReportDto {
  reported: true;
}
