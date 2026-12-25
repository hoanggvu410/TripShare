// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const updatedAt = new Date("2026-12-01T00:00:00Z");
vi.mock("server-only", () => ({}));
vi.mock("@/modules/community/server", () => ({
  listSitemapPlans: vi.fn(async () => [{ id: "p1", updatedAt }]),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

afterEach(() => vi.unstubAllEnvs());

describe("robots.txt and sitemap.xml", () => {
  it("lists the public pages and keeps crawlers out of private ones", async () => {
    vi.stubEnv("APP_URL", "https://example.test");
    expect(await sitemap()).toEqual([
      { url: "https://example.test/" },
      { url: "https://example.test/discover" },
      { url: "https://example.test/plans/p1", lastModified: updatedAt },
    ]);
    const file = robots();
    expect(file.sitemap).toBe("https://example.test/sitemap.xml");
    expect(file.rules).toMatchObject({ disallow: expect.arrayContaining(["/api/", "/trips"]) });
  });

  it("stays valid without a public address", async () => {
    vi.stubEnv("APP_URL", "");
    expect(await sitemap()).toEqual([]);
    expect(robots().sitemap).toBeUndefined();
  });
});
