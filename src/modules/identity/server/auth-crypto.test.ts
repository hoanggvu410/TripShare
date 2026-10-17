import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/modules/identity/server/password";
import { createRawAuthToken, hashAuthToken } from "@/modules/identity/server/token";

describe("auth cryptography", () => {
  it("stores an Argon2id encoded hash and verifies the exact password", async () => {
    const password = "  exact-password  ";
    const encoded = await hashPassword(password);

    expect(encoded).toMatch(/^\$argon2id\$v=19\$m=19456,p=1,t=2\$/);
    await expect(verifyPassword(encoded, password)).resolves.toBe(true);
    await expect(verifyPassword(encoded, password.trim())).resolves.toBe(false);
  });

  it("creates an opaque token and persists only a deterministic SHA-256 hash", () => {
    const raw = createRawAuthToken();
    expect(raw).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashAuthToken(raw)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashAuthToken(raw)).not.toContain(raw);
  });
});
