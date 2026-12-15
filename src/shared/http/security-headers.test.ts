import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const nextConfig = require("../../../next.config.js") as {
  poweredByHeader: boolean;
  headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>>;
};

describe("security headers (M9-B4)", () => {
  it("applies the minimal header set to every path", async () => {
    const rules = await nextConfig.headers();
    expect(rules).toHaveLength(2);
    expect(rules[0].source).toBe("/:path*");
    expect(Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]))).toEqual({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    });
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  // Plan 40 K4: a cached worker would keep serving an old offline page after a deploy.
  it("never lets the browser cache the service worker script", async () => {
    const rule = (await nextConfig.headers()).find(({ source }) => source === "/sw.js");
    expect(Object.fromEntries(rule!.headers.map(({ key, value }) => [key, value]))).toEqual({
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Content-Type": "application/javascript; charset=utf-8",
    });
  });
});
