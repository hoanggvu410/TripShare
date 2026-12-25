import "server-only";

import {
  parseAiEnvironment,
  parseAuthEnvironment,
  parseGeocodingEnvironment,
  parseLocationIqEnvironment,
  parsePhotoEnvironment,
  parseServerEnvironment,
  type AiEnvironment,
  type AuthEnvironment,
  type GeocodingEnvironment,
  type LocationIqEnvironment,
  type PhotoEnvironment,
  type ServerEnvironment,
} from "@/shared/env/schema";
import { logUnexpectedError } from "@/shared/http/log";

/** Lấy cấu hình server. */
export function getServerEnvironment(): ServerEnvironment {
  return parseServerEnvironment({
    NODE_ENV: process.env.NODE_ENV,
  });
}

let cachedAuthEnvironment: AuthEnvironment | undefined;

/** Lấy cấu hình đăng nhập và database. */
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

/**
 * The public address of the app for link previews, robots.txt and the sitemap. Undefined when
 * APP_URL is missing or invalid (a build without it): Next.js then uses the host's own address.
 */
/** Lấy địa chỉ công khai của ứng dụng. */
export function getSiteUrl(): URL | undefined {
  try {
    return new URL(process.env.APP_URL?.trim() ?? "");
  } catch {
    return undefined;
  }
}

let cachedGeocodingEnvironment: GeocodingEnvironment | undefined;

/** Lấy cấu hình tìm địa điểm. */
export function getGeocodingEnvironment(): GeocodingEnvironment {
  cachedGeocodingEnvironment ??= parseGeocodingEnvironment({
    GEOCODING_BASE_URL: process.env.GEOCODING_BASE_URL,
  });

  return cachedGeocodingEnvironment;
}

/**
 * AI-01 provider settings. Not cached: parsing four variables is cheap, and reading them on each
 * call lets tests change them without reloading the module.
 */
/** Lấy cấu hình AI. */
export function getAiEnvironment(): AiEnvironment {
  return parseAiEnvironment({
    AI_API_KEY: process.env.AI_API_KEY,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_MODEL: process.env.AI_MODEL,
    AI_FALLBACK_MODELS: process.env.AI_FALLBACK_MODELS,
  });
}

/** Wave E (plan 34 §4.1). Read at call time so tests can turn LocationIQ on and off. */
/** Lấy cấu hình LocationIQ. */
export function getLocationIqEnvironment(): LocationIqEnvironment {
  return parseLocationIqEnvironment({
    LOCATIONIQ_API_KEY: process.env.LOCATIONIQ_API_KEY,
    LOCATIONIQ_BASE_URL: process.env.LOCATIONIQ_BASE_URL,
  });
}

/** Read at call time, like the AI variables, so tests can change them. */
/** Lấy cấu hình lưu ảnh. */
export function getPhotoEnvironment(): PhotoEnvironment {
  return parsePhotoEnvironment({
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN,
    PHOTO_STORAGE_DRIVER: process.env.PHOTO_STORAGE_DRIVER,
  });
}

/**
 * The plan draft feature exists only when an AI provider key is configured. A broken AI_* setting
 * hides the feature instead of breaking the pages that ask (`/trips/new`, empty My Trips); it is
 * logged, and the draft route still fails loudly when called.
 */
/** Kiểm tra có bật tính năng lập kế hoạch bằng AI. */
export function isPlanDraftEnabled(): boolean {
  try {
    return Boolean(getAiEnvironment().AI_API_KEY);
  } catch (error) {
    logUnexpectedError(error, { route: "env:ai" });
    return false;
  }
}

/**
 * Plan 41 L14b: ADMIN_EMAILS is a comma-separated list of accounts that may review reports. Unset
 * means nobody is an admin and /admin pages answer 404. Read at call time so tests can change it.
 */
/** Lấy danh sách email quản trị viên (chữ thường). */
export function getAdminEmails(): ReadonlySet<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

export interface PushEnvironment {
  publicKey: string;
  privateKey: string;
  /** "mailto:…" or an https URL the push services can use to reach the sender. */
  subject: string;
}

/**
 * Plan 41 L16: VAPID keys for web push (generate with `node scripts/generate-vapid-keys.mjs`).
 * Without both keys push is off: the profile hides the switch and nothing is sent. The subject
 * falls back to APP_URL. Read at call time so tests can change it.
 */
/** Lấy cấu hình web push (VAPID); null khi chưa cấu hình. */
export function getPushEnvironment(): PushEnvironment | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || process.env.APP_URL?.trim() || "";
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}
