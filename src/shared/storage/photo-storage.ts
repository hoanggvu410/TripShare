import "server-only";

import { getPhotoEnvironment } from "@/shared/env/server";
import type { PhotoEnvironment } from "@/shared/env/schema";
import { logUnexpectedError } from "@/shared/http/log";

// Wave D (plan 33 §4.2). Where trip photo files live. `shared/` never imports modules, so the
// content types are spelled out here; they must equal TRIP_PHOTO_CONTENT_TYPES.

export type PhotoContentType = "image/webp" | "image/jpeg";

export interface StoredPhoto {
  url: string;
  /** What delete() takes: the Blob pathname, or the local relative path. */
  storageKey: string;
}

export interface PhotoStorage {
  /** `pathnameWithoutSuffix` like "trips/<tripId>/<photoId>.webp"; the driver adds a random part. */
  put(
    pathnameWithoutSuffix: string,
    bytes: Uint8Array,
    contentType: PhotoContentType,
  ): Promise<StoredPhoto>;
  /** A no-op for an empty list; a key that no longer exists is not an error. */
  delete(storageKeys: string[]): Promise<void>;
  /** For the orphan script only. */
  list(prefix: string, cursor?: string): Promise<{ storageKeys: string[]; cursor?: string }>;
}

export type PhotoStorageDriver = "blob" | "local";

/**
 * Which driver the environment asks for, or none (feature off, D-D14). `local` exists for dev and
 * E2E only: in production it is ignored and the Blob token decides.
 */
export function resolvePhotoStorageDriver(
  environment: PhotoEnvironment,
  nodeEnv: string,
): { driver: PhotoStorageDriver | null; ignoredLocal: boolean } {
  const production = nodeEnv === "production";
  const wantsLocal = environment.PHOTO_STORAGE_DRIVER === "local";
  if (wantsLocal && !production) return { driver: "local", ignoredLocal: false };
  return {
    driver: environment.BLOB_READ_WRITE_TOKEN ? "blob" : null,
    ignoredLocal: wantsLocal && production,
  };
}

function createDriver(driver: PhotoStorageDriver): PhotoStorage {
  // WD-B1 replaces this placeholder.
  throw new Error(`photo storage: ${driver} driver is implemented in WD-B1`);
}

/** null when the feature is off: the upload routes answer 503 and the UI hides the entry points. */
export function getPhotoStorage(): PhotoStorage | null {
  let environment: PhotoEnvironment;
  try {
    environment = getPhotoEnvironment();
  } catch (error) {
    logUnexpectedError(error, { route: "env:photo" });
    return null;
  }
  const { driver, ignoredLocal } = resolvePhotoStorageDriver(
    environment,
    process.env.NODE_ENV ?? "",
  );
  if (ignoredLocal)
    logUnexpectedError(new Error("photo_storage_local_ignored"), { route: "env:photo" });
  return driver ? createDriver(driver) : null;
}

export function isPhotoStorageEnabled(): boolean {
  try {
    const { driver } = resolvePhotoStorageDriver(getPhotoEnvironment(), process.env.NODE_ENV ?? "");
    return driver !== null;
  } catch (error) {
    logUnexpectedError(error, { route: "env:photo" });
    return false;
  }
}

export interface MemoryPhotoStorage extends PhotoStorage {
  readonly files: Map<string, { bytes: Uint8Array; contentType: PhotoContentType }>;
}

/** In-memory store for tests: no network, no disk. */
export function createMemoryPhotoStorage(): MemoryPhotoStorage {
  const files = new Map<string, { bytes: Uint8Array; contentType: PhotoContentType }>();
  let counter = 0;
  return {
    files,
    async put(pathnameWithoutSuffix, bytes, contentType) {
      counter += 1;
      const dot = pathnameWithoutSuffix.lastIndexOf(".");
      const storageKey =
        dot > 0
          ? `${pathnameWithoutSuffix.slice(0, dot)}-m${counter}${pathnameWithoutSuffix.slice(dot)}`
          : `${pathnameWithoutSuffix}-m${counter}`;
      files.set(storageKey, { bytes, contentType });
      return { url: `https://photos.test/${storageKey}`, storageKey };
    },
    async delete(storageKeys) {
      for (const key of storageKeys) files.delete(key);
    },
    async list(prefix) {
      return { storageKeys: [...files.keys()].filter((key) => key.startsWith(prefix)) };
    },
  };
}
