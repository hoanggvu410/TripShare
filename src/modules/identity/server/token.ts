import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { AUTH_TOKEN_BYTES } from "@/modules/identity/domain/constants";

/** Tạo token xác thực ngẫu nhiên. */
export function createRawAuthToken(): string {
  return randomBytes(AUTH_TOKEN_BYTES).toString("base64url");
}

/** Băm token trước khi lưu. */
export function hashAuthToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
