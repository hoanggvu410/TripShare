import { z } from "zod";

/** Kiểu dữ liệu chữ tùy chọn, rỗng thành null. */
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

// Query-string coordinate: absent or blank means "not sent"; otherwise a finite number in range.
/** Kiểu dữ liệu tọa độ tùy chọn trên URL. */
const optionalQueryCoordinate = (min: number, max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce.number().finite().min(min).max(max).optional(),
  );

export const placeSearchQuerySchema = z
  .object({
    q: z.string().trim().min(3).max(200),
    lat: optionalQueryCoordinate(-90, 90),
    lon: optionalQueryCoordinate(-180, 180),
  })
  .refine((value) => (value.lat === undefined) === (value.lon === undefined), {
    message: "lat and lon must be provided together.",
    path: ["lat"],
  });

/** Wave A (plan 30 §4.3): `GET /api/v1/destinations/suggest?q=`. */
export const destinationSuggestQuerySchema = z.strictObject({
  q: z.string().trim().min(2).max(80),
});

export type DestinationSuggestQueryInput = z.output<typeof destinationSuggestQuerySchema>;

export const createCommentSchema = z.strictObject({
  content: z.string().trim().min(1).max(2_000),
  rating: z.number().int().min(1).max(5).optional(),
});

export type CreatePlaceInput = z.output<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.output<typeof updatePlaceSchema>;
export type PlaceSearchQueryInput = z.output<typeof placeSearchQuerySchema>;
export type CreateCommentInput = z.output<typeof createCommentSchema>;
