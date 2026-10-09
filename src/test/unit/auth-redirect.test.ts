import { describe, expect, it } from "vitest";

import { getSafeAuthRedirect } from "@/lib/auth/redirect";

describe("auth return URL allowlist", () => {
  it("keeps supported private destinations and query parameters", () => {
    expect(getSafeAuthRedirect("/trips/abc?tab=plan")).toBe("/trips/abc?tab=plan");
    expect(getSafeAuthRedirect("/profile")).toBe("/profile");
    expect(getSafeAuthRedirect("/invites/accept?token=opaque")).toBe(
      "/invites/accept?token=opaque",
    );
    expect(getSafeAuthRedirect("/plans/public-plan-123?from=discover#day-2")).toBe(
      "/plans/public-plan-123?from=discover#day-2",
    );
    expect(getSafeAuthRedirect("/plans")).toBe("/plans");
  });

  it("rejects absolute, protocol-relative, and non-allowlisted destinations", () => {
    expect(getSafeAuthRedirect("https://evil.example/trips")).toBe("/trips");
    expect(getSafeAuthRedirect("//evil.example/trips")).toBe("/trips");
    expect(getSafeAuthRedirect("/api/auth/session")).toBe("/trips");
    expect(getSafeAuthRedirect("/plan/public-plan-123")).toBe("/trips");
    expect(getSafeAuthRedirect("/discover")).toBe("/trips");
    expect(getSafeAuthRedirect("/plans.evil.example")).toBe("/trips");
  });
});
