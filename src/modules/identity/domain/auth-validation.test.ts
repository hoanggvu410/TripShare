import { describe, expect, it } from "vitest";

import {
  credentialsSchema,
  normalizeEmail,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
} from "@/modules/identity/domain/validation";

describe("auth validation", () => {
  it("canonicalizes email with trim and lowercase only", () => {
    expect(normalizeEmail("  Traveler+Plan@Example.COM ")).toBe("traveler+plan@example.com");
  });

  it("trims the display name but preserves the password", () => {
    const parsed = registerSchema.parse({
      name: "  Linh  ",
      email: " LINH@EXAMPLE.COM ",
      password: "  exact-password  ",
      confirmPassword: "  exact-password  ",
    });
    expect(parsed).toEqual({
      name: "Linh",
      email: "linh@example.com",
      password: "  exact-password  ",
    });
  });

  it("accepts bounded callback candidates for server-side allowlisting", () => {
    expect(
      registerSchema.parse({
        name: "Linh",
        email: "linh@example.com",
        password: "valid-password",
        confirmPassword: "valid-password",
        callbackUrl: "/trips/kyoto",
      }).callbackUrl,
    ).toBe("/trips/kyoto");
    expect(
      resendVerificationSchema.safeParse({
        email: "linh@example.com",
        callbackUrl: "x".repeat(2049),
      }).success,
    ).toBe(false);
  });

  it("rejects short passwords and unknown fields", () => {
    expect(() =>
      registerSchema.parse({
        name: "Linh",
        email: "linh@example.com",
        password: "too-short",
        confirmPassword: "too-short",
      }),
    ).toThrow();
    expect(() =>
      registerSchema.parse({
        name: "Linh",
        email: "linh@example.com",
        password: "valid-password",
        confirmPassword: "valid-password",
        role: "ADMIN",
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

  it("requires Confirm password to equal the password and drops it from the parsed input", () => {
    const base = { name: "Linh", email: "linh@example.com", password: "valid-password" };

    const parsed = registerSchema.parse({ ...base, confirmPassword: "valid-password" });
    expect(parsed).toEqual(base);
    expect(parsed).not.toHaveProperty("confirmPassword");

    const missing = registerSchema.safeParse(base);
    expect(missing.success).toBe(false);
    expect(missing.error?.issues.map((issue) => issue.path)).toContainEqual(["confirmPassword"]);

    const mismatch = registerSchema.safeParse({ ...base, confirmPassword: "valid-passworD" });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues).toEqual([
      expect.objectContaining({ path: ["confirmPassword"], message: "Passwords do not match." }),
    ]);

    // Compared exactly: whitespace is part of the password (it is never trimmed).
    expect(registerSchema.safeParse({ ...base, confirmPassword: "valid-password " }).success).toBe(
      false,
    );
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
