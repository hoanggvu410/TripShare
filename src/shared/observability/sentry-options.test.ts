import { afterEach, describe, expect, it, vi } from "vitest";

import { scrubEvent, sentryOptions } from "@/shared/observability/sentry-options";

afterEach(() => vi.unstubAllEnvs());

describe("Sentry options (M9-B3)", () => {
  it("drops request bodies, headers, cookies and token-bearing query strings", () => {
    const event = scrubEvent({
      request: {
        url: "https://www.tripshare.tech/reset-password?token=secret#x",
        query_string: "token=secret",
        cookies: { session: "s" },
        headers: { authorization: "Bearer t" },
        data: { password: "p" },
      },
      breadcrumbs: [
        { data: { from: "/verify-email?token=a", to: "/login?callbackUrl=%2Ftrips", status: 200 } },
        { data: { url: "/api/v1/places/search?q=hanoi" } },
        {},
      ],
    });

    expect(event.request).toEqual({ url: "https://www.tripshare.tech/reset-password" });
    expect(event.breadcrumbs?.[0].data).toEqual({
      from: "/verify-email",
      to: "/login",
      status: 200,
    });
    expect(event.breadcrumbs?.[1].data).toEqual({ url: "/api/v1/places/search" });
  });

  it("reports only from production with a DSN, never with default PII or tracing", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(sentryOptions("https://key@o1.ingest.sentry.io/1")).toMatchObject({
      enabled: true,
      sendDefaultPii: false,
      tracesSampleRate: 0,
    });
    expect(sentryOptions("  ").enabled).toBe(false);
    expect(sentryOptions(undefined).enabled).toBe(false);

    vi.stubEnv("NODE_ENV", "test");
    expect(sentryOptions("https://key@o1.ingest.sentry.io/1").enabled).toBe(false);
  });
});
