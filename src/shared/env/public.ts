/**
 * Browser-visible environment. Next inlines each `process.env.NEXT_PUBLIC_*` reference at build
 * time, so every variable is read by its literal name here; never pass the complete process.env
 * object. Values are public: they end up in the client bundle.
 */
export interface PublicEnvironmentInput {
  NEXT_PUBLIC_CARTO_BASEMAPS_KEY?: string;
  NEXT_PUBLIC_SENTRY_DSN?: string;
  /** Set by next.config.js from the Blob token's store id, not by hand (plan 41 L22). */
  PHOTO_IMAGE_HOST?: string;
}

/** Đọc biến môi trường dùng ở trình duyệt. */
export function parsePublicEnvironment(input: PublicEnvironmentInput) {
  return Object.freeze({
    /** CARTO Basemaps key for raster tiles; empty means "use the OpenStreetMap fallback". */
    cartoBasemapsKey: input.NEXT_PUBLIC_CARTO_BASEMAPS_KEY?.trim() ?? "",
    /** Sentry DSN for error reports; empty means "do not report". A DSN is not a secret. */
    sentryDsn: input.NEXT_PUBLIC_SENTRY_DSN?.trim() ?? "",
    /** Host of the photo store whose files may be resized; empty means "always the original". */
    photoImageHost: input.PHOTO_IMAGE_HOST?.trim() ?? "",
  });
}

export const publicEnvironment = parsePublicEnvironment({
  NEXT_PUBLIC_CARTO_BASEMAPS_KEY: process.env.NEXT_PUBLIC_CARTO_BASEMAPS_KEY,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  PHOTO_IMAGE_HOST: process.env.PHOTO_IMAGE_HOST,
});

export type PublicEnvironment = typeof publicEnvironment;
