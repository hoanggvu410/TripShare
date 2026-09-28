import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null)
    .optional();

const latitude = z.number().finite().min(-90).max(90);
const longitude = z.number().finite().min(-180).max(180);

export const createPlaceSchema = z.strictObject({
  name: z.string().trim().min(1).max(160),
  address: optionalText(500),
  latitude,
  longitude,
  category: optionalText(80),
});

export const updatePlaceSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(160).optional(),
    address: optionalText(500),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    category: optionalText(80),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required." });

export const createCommentSchema = z.strictObject({
  content: z.string().trim().min(1).max(2_000),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});

export type CreatePlaceInput = z.output<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.output<typeof updatePlaceSchema>;
export type CreateCommentInput = z.output<typeof createCommentSchema>;
