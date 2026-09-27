import { describe, expect, it } from "vitest";

import { getSafeAuthRedirect } from "@/lib/auth/redirect";

describe("auth return URL allowlist", () => {
  it("keeps supported private destinations and query parameters", () => {
    expect(getSafeAuthRedirect("/trips/abc?tab=plan")).toBe("/trips/abc?tab=plan");
    expect(getSafeAuthRedirect("/profile")).toBe("/profile");
    expect(getSafeAuthRedirect("/invites/accept?token=opaque")).toBe(
      "/invites/accept?token=opaque",
    );
  });

  it("rejects absolute, protocol-relative, and non-allowlisted destinations", () => {
    expect(getSafeAuthRedirect("https://evil.example/trips")).toBe("/trips");
    expect(getSafeAuthRedirect("//evil.example/trips")).toBe("/trips");
    expect(getSafeAuthRedirect("/api/auth/session")).toBe("/trips");
  });
});
