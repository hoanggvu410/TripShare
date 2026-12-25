import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { del, list as listBlobs, put } from "@vercel/blob";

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
/** Chọn nơi lưu ảnh theo cấu hình. */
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

/** Any failure of the store itself; the photo service turns it into PHOTO_STORAGE_UNAVAILABLE. */
export class PhotoStorageError extends Error {
  constructor(operation: string, cause: unknown) {
    super(`photo storage ${operation} failed`, { cause });
    this.name = "PhotoStorageError";
  }
}

/**
 * One week. A photo's URL never changes content, but Vercel keeps the resized copies as long as the
 * original says, and nothing purges them when a photo is deleted (plan 41 L22).
 */
const BLOB_CACHE_SECONDS = 604_800;

/** Lưu ảnh trên Vercel Blob. */
function createBlobStorage(): PhotoStorage {
  return {
    async put(pathnameWithoutSuffix, bytes, contentType) {
      try {
        const blob = await put(pathnameWithoutSuffix, Buffer.from(bytes), {
          access: "public",
          addRandomSuffix: true,
          contentType,
          cacheControlMaxAge: BLOB_CACHE_SECONDS,
        });
        return { url: blob.url, storageKey: blob.pathname };
      } catch (error) {
        throw new PhotoStorageError("put", error);
      }
    },
    async delete(storageKeys) {
      if (storageKeys.length === 0) return;
      try {
        await del(storageKeys);
      } catch (error) {
        throw new PhotoStorageError("delete", error);
      }
    },
    async list(prefix, cursor) {
      try {
        const page = await listBlobs({ prefix, cursor, limit: 1000 });
        return {
          storageKeys: page.blobs.map((blob) => blob.pathname),
          cursor: page.hasMore ? page.cursor : undefined,
        };
      } catch (error) {
        throw new PhotoStorageError("list", error);
      }
    },
  };
}

// Local driver (dev and E2E only): files under .tripshare/photos, served by the dev-photos route.
const LOCAL_ROOT_SEGMENTS = [".tripshare", "photos"];
const LOCAL_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]*$/;
const LOCAL_EXTENSIONS: Record<string, PhotoContentType> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
};

/** Thư mục lưu ảnh cục bộ. */
function localRoot(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), ...LOCAL_ROOT_SEGMENTS);
}

/** The absolute path of a key inside the local root, or null when the key is not safe. */
/** Đổi khóa ảnh thành đường dẫn file an toàn. */
function localPath(storageKey: string): string | null {
  if (!LOCAL_KEY.test(storageKey) || storageKey.split("/").includes("..")) return null;
  const root = localRoot();
  const resolved = path.resolve(/*turbopackIgnore: true*/ root, storageKey);
  return resolved.startsWith(root + path.sep) ? resolved : null;
}

export const LOCAL_PHOTO_URL_PREFIX = "/api/v1/dev-photos/";

/** Lưu ảnh trên đĩa (khi phát triển). */
function createLocalStorage(): PhotoStorage {
  return {
    async put(pathnameWithoutSuffix, bytes) {
      const extension = path.posix.extname(pathnameWithoutSuffix);
      const stem = pathnameWithoutSuffix.slice(0, pathnameWithoutSuffix.length - extension.length);
      const storageKey = `${stem}-${randomUUID().slice(0, 8)}${extension}`;
      const target = localPath(storageKey);
      if (!target) throw new PhotoStorageError("put", new Error("unsafe key"));
      try {
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes);
      } catch (error) {
        throw new PhotoStorageError("put", error);
      }
      return { url: `${LOCAL_PHOTO_URL_PREFIX}${storageKey}`, storageKey };
    },
    async delete(storageKeys) {
      for (const key of storageKeys) {
        const target = localPath(key);
        if (target) await rm(target, { force: true });
      }
    },
    async list(prefix) {
      const root = localRoot();
      const found: string[] = [];
      /** Duyệt thư mục ảnh. */
      async function walk(directory: string) {
        let entries;
        try {
          entries = await readdir(directory, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const full = path.join(directory, entry.name);
          if (entry.isDirectory()) await walk(full);
          else found.push(path.relative(root, full).split(path.sep).join("/"));
        }
      }
      await walk(root);
      return { storageKeys: found.filter((key) => key.startsWith(prefix)) };
    },
  };
}

/** For the dev-photos route: a local file and its type, or null for an unsafe or missing key. */
/** Đọc file ảnh cục bộ. */
export async function readLocalPhoto(
  storageKey: string,
): Promise<{ bytes: Uint8Array; contentType: PhotoContentType } | null> {
  const target = localPath(storageKey);
  const contentType = LOCAL_EXTENSIONS[path.posix.extname(storageKey)];
  if (!target || !contentType) return null;
  try {
    return { bytes: new Uint8Array(await readFile(target)), contentType };
  } catch {
    return null;
  }
}

/** True when the environment selects the local driver (never in production). */
/** Kiểm tra đang lưu ảnh cục bộ. */
export function isLocalPhotoStorage(): boolean {
  try {
    return (
      resolvePhotoStorageDriver(getPhotoEnvironment(), process.env.NODE_ENV ?? "").driver ===
      "local"
    );
  } catch {
    return false;
  }
}

/** Tạo bộ lưu ảnh theo loại. */
function createDriver(driver: PhotoStorageDriver): PhotoStorage {
  return driver === "blob" ? createBlobStorage() : createLocalStorage();
}

/** null when the feature is off: the upload routes answer 503 and the UI hides the entry points. */
/** Lấy bộ lưu ảnh đang cấu hình. */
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

/** Kiểm tra tính năng ảnh có bật không. */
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
/** Bộ lưu ảnh trong bộ nhớ (cho test). */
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
