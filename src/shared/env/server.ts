import "server-only";

import {
  parseAuthEnvironment,
  parseGeocodingEnvironment,
  parseServerEnvironment,
  type AuthEnvironment,
  type GeocodingEnvironment,
  type ServerEnvironment,
} from "@/shared/env/schema";

export function getServerEnvironment(): ServerEnvironment {
  return parseServerEnvironment({
    NODE_ENV: process.env.NODE_ENV,
  });
}

let cachedAuthEnvironment: AuthEnvironment | undefined;

export function getAuthEnvironment(): AuthEnvironment {
  cachedAuthEnvironment ??= parseAuthEnvironment({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL:
      process.env.NODE_ENV === "test"
        ? (process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL)
        : process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    TRIP_INVITE_SECRET: process.env.TRIP_INVITE_SECRET,
    APP_URL: process.env.APP_URL,
    AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    AUTH_EMAIL_CAPTURE_FILE: process.env.AUTH_EMAIL_CAPTURE_FILE,
  });

  return cachedAuthEnvironment;
}

let cachedGeocodingEnvironment: GeocodingEnvironment | undefined;

export function getGeocodingEnvironment(): GeocodingEnvironment {
  cachedGeocodingEnvironment ??= parseGeocodingEnvironment({
    GEOCODING_BASE_URL: process.env.GEOCODING_BASE_URL,
  });

  return cachedGeocodingEnvironment;
}
