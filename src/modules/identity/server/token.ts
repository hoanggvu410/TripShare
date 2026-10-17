import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { AUTH_TOKEN_BYTES } from "@/modules/identity/domain/constants";

export function createRawAuthToken(): string {
  return randomBytes(AUTH_TOKEN_BYTES).toString("base64url");
}

export function hashAuthToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
