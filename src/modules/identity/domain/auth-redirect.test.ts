import { describe, expect, it } from "vitest";

import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";

describe("auth return URL allowlist", () => {
  it("defaults to Explore without an explicit callback", () => {
    expect(getSafeAuthRedirect(undefined)).toBe("/discover");
    expect(getSafeAuthRedirect(null)).toBe("/discover");
    expect(getSafeAuthRedirect("")).toBe("/discover");
  });

  it("keeps supported private destinations and query parameters", () => {
    expect(getSafeAuthRedirect("/discover?q=beach#results")).toBe("/discover?q=beach#results");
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

  it("allows exactly the landing page, which sign-out returns to", () => {
    expect(getSafeAuthRedirect("/")).toBe("/");
    expect(getSafeAuthRedirect("/?from=signout")).toBe("/?from=signout");
    expect(getSafeAuthRedirect("/api/auth/session")).toBe("/discover");
    expect(getSafeAuthRedirect("/settings")).toBe("/discover");
  });

  it("rejects absolute, protocol-relative, and non-allowlisted destinations", () => {
    expect(getSafeAuthRedirect("https://evil.example/trips")).toBe("/discover");
    expect(getSafeAuthRedirect("//evil.example/trips")).toBe("/discover");
    expect(getSafeAuthRedirect("/api/auth/session")).toBe("/discover");
    expect(getSafeAuthRedirect("/plan/public-plan-123")).toBe("/discover");
    expect(getSafeAuthRedirect("/plans.evil.example")).toBe("/discover");
  });
});
