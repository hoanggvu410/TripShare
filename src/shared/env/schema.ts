import { z } from "zod";

import { parseEnvironment } from "@/shared/env/core";

export const serverEnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const optionalNonEmptyString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

export const authEnvironmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().url().startsWith("postgresql://"),
    AUTH_SECRET: z.string().min(32),
    TRIP_INVITE_SECRET: z.string().min(32),
    APP_URL: z.string().url(),
    AUTH_GOOGLE_ID: optionalNonEmptyString,
    AUTH_GOOGLE_SECRET: optionalNonEmptyString,
    RESEND_API_KEY: optionalNonEmptyString,
    EMAIL_FROM: optionalNonEmptyString,
    AUTH_EMAIL_CAPTURE_FILE: optionalNonEmptyString,
  })
  .superRefine((value, context) => {
    if (Boolean(value.AUTH_GOOGLE_ID) !== Boolean(value.AUTH_GOOGLE_SECRET)) {
      context.addIssue({
        code: "custom",
        path: [value.AUTH_GOOGLE_ID ? "AUTH_GOOGLE_SECRET" : "AUTH_GOOGLE_ID"],
        message: "Google OAuth credentials must be configured together.",
      });
    }

    if (Boolean(value.RESEND_API_KEY) !== Boolean(value.EMAIL_FROM)) {
      context.addIssue({
        code: "custom",
        path: [value.RESEND_API_KEY ? "EMAIL_FROM" : "RESEND_API_KEY"],
        message: "Resend credentials must be configured together.",
      });
    }
  });

export const DEFAULT_GEOCODING_BASE_URL = "https://photon.komoot.io";

// Optional Photon-compatible geocoder. Empty or absent means the public Photon endpoint.
export const geocodingEnvironmentSchema = z.object({
  GEOCODING_BASE_URL: z
    .preprocess(
      (value) => (value === "" ? undefined : value),
      z
        .string()
        .url()
        .refine((value) => /^https?:\/\//i.test(value))
        .optional(),
    )
    .transform((value) => value ?? DEFAULT_GEOCODING_BASE_URL),
});

export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;
export type AuthEnvironment = z.infer<typeof authEnvironmentSchema>;
export type GeocodingEnvironment = z.infer<typeof geocodingEnvironmentSchema>;

export function parseServerEnvironment(input: unknown): ServerEnvironment {
  return parseEnvironment(serverEnvironmentSchema, input);
}

export function parseAuthEnvironment(input: unknown): AuthEnvironment {
  return parseEnvironment(authEnvironmentSchema, input);
}

export function parseGeocodingEnvironment(input: unknown): GeocodingEnvironment {
  return parseEnvironment(geocodingEnvironmentSchema, input);
}
