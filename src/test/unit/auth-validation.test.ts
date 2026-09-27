import { describe, expect, it } from "vitest";

import {
  credentialsSchema,
  normalizeEmail,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/auth/validation";

describe("auth validation", () => {
  it("canonicalizes email with trim and lowercase only", () => {
    expect(normalizeEmail("  Traveler+Plan@Example.COM ")).toBe("traveler+plan@example.com");
  });

  it("trims the display name but preserves the password", () => {
    const parsed = registerSchema.parse({
      name: "  Linh  ",
      email: " LINH@EXAMPLE.COM ",
      password: "  exact-password  ",
    });
    expect(parsed).toEqual({
      name: "Linh",
      email: "linh@example.com",
      password: "  exact-password  ",
    });
  });

  it("rejects short passwords and unknown fields", () => {
    expect(() =>
      registerSchema.parse({
        name: "Linh",
        email: "linh@example.com",
        password: "too-short",
      }),
    ).toThrow();
    expect(() =>
      credentialsSchema.parse({
        email: "linh@example.com",
        password: "valid-password",
        status: "ACTIVE",
      }),
    ).toThrow();
  });

  it("requires a 32-byte base64url token", () => {
    expect(
      resetPasswordSchema.safeParse({ token: "a".repeat(43), password: "valid-password" }).success,
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({ token: "a".repeat(42), password: "valid-password" }).success,
    ).toBe(false);
  });
});
