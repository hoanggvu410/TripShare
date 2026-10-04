import { z } from "zod";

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
  })
  .strict();

export type PublishPlanInput = z.output<typeof publishPlanSchema>;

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
    places: z.array(publicPlanSnapshotPlaceSchema),
    days: z.array(publicPlanSnapshotDaySchema).min(1),
  })
  .strict();
