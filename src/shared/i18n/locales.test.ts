import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  INTL_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
  localeFromAcceptLanguage,
  localeFromCookieHeader,
  resolveLocale,
  stripLocalePrefix,
  toLocale,
} from "@/shared/i18n/locales";

describe("locales (plan 39 J-D1)", () => {
  it("has en and vi with en as the default", () => {
    expect(LOCALES).toEqual(["en", "vi"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_COOKIE).toBe("tripshare-locale");
    expect(INTL_LOCALE).toEqual({ en: "en-US", vi: "vi-VN" });
  });

  it.each([
    ["en", true],
    ["vi", true],
    ["fr", false],
    ["VI", false],
    ["", false],
    [undefined, false],
    [1, false],
  ])("isLocale(%j) is %s", (value, expected) => {
    expect(isLocale(value)).toBe(expected);
  });

  it("toLocale falls back to en", () => {
    expect(toLocale("vi")).toBe("vi");
    expect(toLocale("fr")).toBe("en");
    expect(toLocale(undefined)).toBe("en");
  });
});

describe("localeFromAcceptLanguage (plan 39 J-D2)", () => {
  it.each([
    ["vi-VN,vi;q=0.9,en;q=0.8", "vi"],
    ["vi", "vi"],
    ["VI-vn", "vi"],
    ["en-US,en;q=0.9,vi;q=0.8", "en"],
    ["video", "en"],
    ["", "en"],
  ])("%j → %s", (header, expected) => {
    expect(localeFromAcceptLanguage(header)).toBe(expected);
  });

  it("defaults to en without a header", () => {
    expect(localeFromAcceptLanguage(null)).toBe("en");
    expect(localeFromAcceptLanguage(undefined)).toBe("en");
  });
});

describe("localeFromCookieHeader", () => {
  it("reads the locale cookie among others", () => {
    expect(localeFromCookieHeader("a=1; tripshare-locale=vi; b=2")).toBe("vi");
    expect(localeFromCookieHeader("tripshare-locale=en")).toBe("en");
  });

  it("ignores missing, invalid and look-alike cookies", () => {
    expect(localeFromCookieHeader("")).toBeUndefined();
    expect(localeFromCookieHeader(null)).toBeUndefined();
    expect(localeFromCookieHeader("tripshare-locale=fr")).toBeUndefined();
    expect(localeFromCookieHeader("x-tripshare-locale=vi")).toBeUndefined();
  });
});

describe("resolveLocale (J-D2 order)", () => {
  it("prefers the cookie, then Accept-Language, then en", () => {
    expect(resolveLocale({ cookie: "en", acceptLanguage: "vi-VN" })).toBe("en");
    expect(resolveLocale({ cookie: "vi", acceptLanguage: "en-US" })).toBe("vi");
    expect(resolveLocale({ cookie: "fr", acceptLanguage: "vi" })).toBe("vi");
    expect(resolveLocale({ cookie: undefined, acceptLanguage: null })).toBe("en");
  });
});

describe("stripLocalePrefix", () => {
  it.each([
    ["/en/trips", "/trips"],
    ["/vi/plans/abc", "/plans/abc"],
    ["/vi", "/"],
    ["/en", "/"],
    ["/trips", "/trips"],
    ["/video", "/video"],
    ["/envoy/x", "/envoy/x"],
    ["/", "/"],
  ])("%s → %s", (path, expected) => {
    expect(stripLocalePrefix(path)).toBe(expected);
  });
});
