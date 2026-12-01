// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { config, localeFromAcceptLanguage, proxy } from "@/proxy";

function request(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, "http://localhost:3000"), { headers });
}

const rewriteOf = (response: Response) => response.headers.get("x-middleware-rewrite");

describe("localeFromAcceptLanguage (plan 39 J-D2)", () => {
  it.each([
    ["vi-VN,vi;q=0.9,en;q=0.8", "vi"],
    ["vi", "vi"],
    ["en-US,en;q=0.9,vi;q=0.8", "en"],
    ["video", "en"],
    ["", "en"],
  ])("%j → %s", (header, expected) => {
    expect(localeFromAcceptLanguage(header)).toBe(expected);
  });

  it("defaults to en without a header", () => {
    expect(localeFromAcceptLanguage(null)).toBe("en");
  });
});

describe("proxy (plan 39 J-D3)", () => {
  it("rewrites to the cookie's locale and keeps the query string", () => {
    const response = proxy(
      request("/login?callbackUrl=%2Ftrips", { cookie: "tripshare-locale=vi" }),
    );
    expect(rewriteOf(response)).toBe("http://localhost:3000/vi/login?callbackUrl=%2Ftrips");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("prefers the cookie over Accept-Language", () => {
    const response = proxy(
      request("/discover", { cookie: "tripshare-locale=en", "accept-language": "vi-VN" }),
    );
    expect(rewriteOf(response)).toBe("http://localhost:3000/en/discover");
  });

  it("falls back to Accept-Language, then en, and ignores an unknown cookie", () => {
    expect(rewriteOf(proxy(request("/", { "accept-language": "vi-VN,vi;q=0.9" })))).toBe(
      "http://localhost:3000/vi",
    );
    expect(rewriteOf(proxy(request("/trips", { cookie: "tripshare-locale=fr" })))).toBe(
      "http://localhost:3000/en/trips",
    );
  });

  it.each([
    ["/vi/login?next=1", "/login?next=1", "vi"],
    ["/en", "/", "en"],
    ["/vi/", "/", "vi"],
    ["/en/plans/abc", "/plans/abc", "en"],
  ])("308-redirects %s to %s and remembers %s", (from, to, locale) => {
    const response = proxy(request(from, { cookie: "tripshare-locale=en" }));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`http://localhost:3000${to}`);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`tripshare-locale=${locale}`);
    expect(cookie).toContain("Path=/");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie.toLowerCase()).not.toContain("httponly");
  });

  it("does not treat a path that only starts with en or vi as a locale", () => {
    expect(rewriteOf(proxy(request("/view")))).toBe("http://localhost:3000/en/view");
    expect(rewriteOf(proxy(request("/english")))).toBe("http://localhost:3000/en/english");
  });

  it("matches pages but not route handlers, build assets or files", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    for (const page of ["/", "/login", "/plans/abc", "/trips/t1/expenses", "/apiary"]) {
      expect(pattern.test(page), page).toBe(true);
    }
    for (const skipped of [
      "/api",
      "/api/v1/trips",
      "/_next/static/chunks/a.js",
      "/_next/image",
      "/icon.svg",
      "/landing/hoi-an.jpg",
    ]) {
      expect(pattern.test(skipped), skipped).toBe(false);
    }
  });
});
