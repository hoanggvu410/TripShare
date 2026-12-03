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

/** Đổi chuỗi rỗng thành không có giá trị. */
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const optionalHttpUrl = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value))
    .optional(),
);

// Wave E (plan 34 E-D12): eu1 is the closer of LocationIQ's two regions to Vercel sin1.
export const DEFAULT_LOCATIONIQ_BASE_URL = "https://eu1.locationiq.com";

// Wave E (plan 34 §4.1). Without a key every lookup uses Photon, as before Wave E.
export const locationIqEnvironmentSchema = z.object({
  LOCATIONIQ_API_KEY: optionalNonEmptyString,
  LOCATIONIQ_BASE_URL: optionalHttpUrl.transform((value) =>
    (value ?? DEFAULT_LOCATIONIQ_BASE_URL).replace(/\/+$/, ""),
  ),
});

export const AI_PROVIDERS = [
  "gemini",
  "openai",
  "deepseek",
  "groq",
  "openrouter",
  "custom",
] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];
export const DEFAULT_AI_PROVIDER: AiProviderName = "gemini";

export const AI_FALLBACK_MODELS_MAX = 3;
const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;

// Comma list of model ids tried after AI_MODEL when it is unavailable (plan 34 E-D5, revised
// 2026-11-07): OpenRouter walks it itself; other providers call the next model with the same key.
const aiFallbackModels = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value.trim() === ""
        ? undefined
        : value.split(",").map((part) => part.trim())
      : value,
  z
    .array(z.string().regex(MODEL_ID_PATTERN, "Expected comma-separated model ids."))
    .min(1)
    .max(AI_FALLBACK_MODELS_MAX)
    .optional(),
);

// AI-01 plan draft (plan 29 §6.2). Without AI_API_KEY the feature is hidden. AI_PROVIDER picks
// the JSON mode, request parameters and the default base URL and model; `custom` has no defaults.
export const aiEnvironmentSchema = z
  .object({
    AI_API_KEY: optionalNonEmptyString,
    AI_PROVIDER: z
      .preprocess(emptyToUndefined, z.enum(AI_PROVIDERS).optional())
      .transform((value) => value ?? DEFAULT_AI_PROVIDER),
    AI_BASE_URL: optionalHttpUrl,
    AI_MODEL: optionalNonEmptyString,
    AI_FALLBACK_MODELS: aiFallbackModels,
  })
  .superRefine((value, context) => {
    if (value.AI_PROVIDER !== "custom") return;
    for (const variable of ["AI_BASE_URL", "AI_MODEL"] as const) {
      if (!value[variable]) {
        context.addIssue({
          code: "custom",
          path: [variable],
          message: "AI_PROVIDER=custom requires AI_BASE_URL and AI_MODEL.",
        });
      }
    }
  });

export const PHOTO_STORAGE_DRIVERS = ["blob", "local"] as const;

// Wave D trip photos (plan 33 D-D14). Without a Blob token (and without the dev-only local driver)
// the upload entry points are hidden; photos that already exist still show.
export const photoEnvironmentSchema = z.object({
  BLOB_READ_WRITE_TOKEN: optionalNonEmptyString,
  PHOTO_STORAGE_DRIVER: z.preprocess(emptyToUndefined, z.enum(PHOTO_STORAGE_DRIVERS).optional()),
});

export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;
export type AuthEnvironment = z.infer<typeof authEnvironmentSchema>;
export type GeocodingEnvironment = z.infer<typeof geocodingEnvironmentSchema>;
export type LocationIqEnvironment = z.infer<typeof locationIqEnvironmentSchema>;
export type AiEnvironment = z.infer<typeof aiEnvironmentSchema>;
export type PhotoEnvironment = z.infer<typeof photoEnvironmentSchema>;

/** Kiểm tra biến môi trường server. */
export function parseServerEnvironment(input: unknown): ServerEnvironment {
  return parseEnvironment(serverEnvironmentSchema, input);
}

/** Kiểm tra biến môi trường đăng nhập và database. */
export function parseAuthEnvironment(input: unknown): AuthEnvironment {
  return parseEnvironment(authEnvironmentSchema, input);
}

/** Kiểm tra biến môi trường tìm địa điểm. */
export function parseGeocodingEnvironment(input: unknown): GeocodingEnvironment {
  return parseEnvironment(geocodingEnvironmentSchema, input);
}

/** Kiểm tra biến môi trường LocationIQ. */
export function parseLocationIqEnvironment(input: unknown): LocationIqEnvironment {
  return parseEnvironment(locationIqEnvironmentSchema, input);
}

/** Kiểm tra biến môi trường AI. */
export function parseAiEnvironment(input: unknown): AiEnvironment {
  return parseEnvironment(aiEnvironmentSchema, input);
}

/** Kiểm tra biến môi trường lưu ảnh. */
export function parsePhotoEnvironment(input: unknown): PhotoEnvironment {
  return parseEnvironment(photoEnvironmentSchema, input);
}
