import { afterEach, describe, expect, it } from "vitest";

import { writeLocaleCookie } from "@/shared/i18n/locale-cookie";
import { localeFromCookieHeader } from "@/shared/i18n/locales";

describe("writeLocaleCookie (J-D2)", () => {
  afterEach(() => {
    document.cookie = "tripshare-locale=; Path=/; Max-Age=0";
  });

  it("stores the locale where the client and the proxy can read it", () => {
    writeLocaleCookie("vi");
    expect(localeFromCookieHeader(document.cookie)).toBe("vi");
    writeLocaleCookie("en");
    expect(localeFromCookieHeader(document.cookie)).toBe("en");
  });
});
