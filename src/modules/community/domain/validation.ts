import { z } from "zod";

import {
  PUBLIC_COMMENT_MAX_LENGTH,
  PUBLIC_COMMENT_PAGE_MAX,
  PUBLIC_COMMENT_PAGE_SIZE,
  PUBLIC_PLAN_SORTS,
} from "@/modules/community/domain/engagement";
import { PEOPLE_FILTERS, SPEND_FILTERS } from "@/modules/community/domain/spend";
import { isCalendarDate } from "@/shared/calendar/calendar-date";

const nullableTrimmedDescription = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => (value ? value : null));

export const publishPlanSchema = z
  .object({
    title: z.string().trim().min(1),
    description: nullableTrimmedDescription,
    destination: z.string().trim().min(1),
    // Wave I (I-D3): "Show total cost"; a body from before Wave I has no key and publishes spend.
    showSpend: z.boolean().default(true),
  })
  .strict();

export type PublishPlanInput = z.output<typeof publishPlanSchema>;

const optionalTrimmedQuery = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const positiveIntegerQuery = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .refine(Number.isSafeInteger);

export const publicPlanListQuerySchema = z
  .object({
    q: optionalTrimmedQuery,
    destination: optionalTrimmedQuery,
    durationDays: positiveIntegerQuery.optional(),
    cursor: z.string().min(1).optional(),
    limit: positiveIntegerQuery.refine((value) => value <= 50).default(20),
    sort: z.enum(PUBLIC_PLAN_SORTS).default("newest"),
    // Wave I (I-D4, I-D1): group size and spend tier; plans with a null value never match.
    people: z.enum(PEOPLE_FILTERS).optional(),
    spend: z.enum(SPEND_FILTERS).optional(),
  })
  .strict();

export type PublicPlanListQueryInput = z.output<typeof publicPlanListQuerySchema>;

export const createPublicCommentSchema = z
  .object({ content: z.string().trim().min(1).max(PUBLIC_COMMENT_MAX_LENGTH) })
  .strict();

export type CreatePublicCommentInput = z.output<typeof createPublicCommentSchema>;

export const publicCommentListQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: positiveIntegerQuery
      .refine((value) => value <= PUBLIC_COMMENT_PAGE_MAX)
      .default(PUBLIC_COMMENT_PAGE_SIZE),
  })
  .strict();

export type PublicCommentListQueryInput = z.output<typeof publicCommentListQuerySchema>;

const publicPlanSnapshotPlaceSchema = z
  .object({
    key: z.string().regex(/^place_[1-9]\d*$/),
    name: z.string().min(1),
    address: z.string().nullable(),
    latitude: z.number().finite(),
    longitude: z.number().finite(),
    category: z.string().nullable(),
  })
  .strict();

const publicPlanSnapshotItemSchema = z
  .object({
    placeKey: z.string().regex(/^place_[1-9]\d*$/),
    order: z.number().int().nonnegative(),
    startTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    notes: z.string().nullable(),
  })
  .strict();

const publicPlanSnapshotDaySchema = z
  .object({
    dayIndex: z.number().int().positive(),
    notes: z.string().nullable(),
    items: z.array(publicPlanSnapshotItemSchema),
  })
  .strict();

export const publicPlanSnapshotV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    // Optional trip-wide notes (M9-F7); snapshots published before it have no `notes`.
    notes: z.string().min(1).max(4000).optional(),
    places: z.array(publicPlanSnapshotPlaceSchema),
    days: z.array(publicPlanSnapshotDaySchema).min(1),
  })
  .strict();

const supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));

const cloneCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/)
  .refine((value) => supportedCurrencies.has(value), "Use a supported ISO 4217 currency code.");

export const clonePublicPlanSchema = z
  .object({
    startDate: z.string().refine(isCalendarDate, "Use a valid YYYY-MM-DD calendar date."),
    name: z.string().trim().min(1).optional(),
    currency: cloneCurrency.default("VND"),
  })
  .strict();

export type ClonePublicPlanInput = z.output<typeof clonePublicPlanSchema>;
