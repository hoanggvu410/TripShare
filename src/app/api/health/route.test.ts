import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { register } from "@/instrumentation";

describe("GET /api/health (M9-B1)", () => {
  it("returns ok without caching or configuration details", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("instrumentation register (M9-B1)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("warns once in production when realtime configuration is missing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LIVEBLOCKS_SECRET_KEY", "");
    vi.stubEnv("LIVEBLOCKS_WEBHOOK_SECRET", "set");
    register();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({
      event: "missing_server_configuration",
      missing: ["LIVEBLOCKS_SECRET_KEY"],
    });
  });

  it("stays quiet when configured or outside production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LIVEBLOCKS_SECRET_KEY", "set");
    vi.stubEnv("LIVEBLOCKS_WEBHOOK_SECRET", "set");
    register();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LIVEBLOCKS_SECRET_KEY", "");
    register();
    expect(warn).not.toHaveBeenCalled();
  });
});
