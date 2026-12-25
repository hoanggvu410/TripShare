// Plan 41 L14b: the admin report queue. Reports are grouped by what they are about (a plan, one
// photo or one comment), so ten reports of the same comment are one row to decide on.
import { z } from "zod";

import type { ReportReason } from "@/modules/community/domain/report";

export const REPORT_QUEUE_STATUSES = ["open", "resolved"] as const;
export type ReportQueueStatus = (typeof REPORT_QUEUE_STATUSES)[number];

export const REPORT_RESOLUTIONS = ["DISMISSED", "REMOVED"] as const;
export type ReportResolution = (typeof REPORT_RESOLUTIONS)[number];

export const resolveReportsSchema = z
  .strictObject({
    publicPlanId: z.string().min(1).max(64),
    /** Null, without a photo: the reports about the plan itself. */
    commentId: z.string().min(1).max(64).nullable(),
    photoId: z.string().min(1).max(64).nullable().optional(),
    /** DISMISS keeps the content; REMOVE unpublishes the plan, takes the photo off or hides the comment. */
    action: z.enum(["DISMISS", "REMOVE"]),
  })
  .refine((input) => !(input.commentId && input.photoId), {
    message: "Resolve a comment or a photo, not both.",
  });

export type ResolveReportsInput = z.output<typeof resolveReportsSchema>;

/** Most notes shown per row, newest first. */
export const REPORT_QUEUE_NOTES = 5;

export interface ReportQueueItemDto {
  publicPlanId: string;
  planTitle: string;
  planStatus: "PUBLISHED" | "UNPUBLISHED";
  /** L14c: an admin removed the plan; the author cannot publish it again until it is reinstated. */
  planRemoved: boolean;
  planAuthorName: string;
  /** Comment and photo are both null when the reports are about the plan itself. */
  comment: { id: string; content: string; authorName: string; deleted: boolean } | null;
  /** L21: `url` is null once the photo was deleted; `hidden`: no longer on the public plan. */
  photo: { id: string; url: string | null; hidden: boolean } | null;
  reportCount: number;
  reasons: Partial<Record<ReportReason, number>>;
  notes: string[];
  firstReportedAt: string;
  lastReportedAt: string;
  /** Null in the open queue. */
  resolution: { action: ReportResolution; resolvedAt: string } | null;
}

export interface ReportQueueDto {
  status: ReportQueueStatus;
  items: ReportQueueItemDto[];
}
