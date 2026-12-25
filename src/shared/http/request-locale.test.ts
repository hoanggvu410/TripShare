import { describe, expect, it } from "vitest";

import { requestLocale } from "@/shared/http/request-locale";

describe("requestLocale", () => {
  it.each([
    [{}, "en"],
    [{ "accept-language": "vi-VN,vi;q=0.9,en;q=0.8" }, "vi"],
    [{ "accept-language": "fr-FR" }, "en"],
    [{ cookie: "a=1; tripshare-locale=en", "accept-language": "vi" }, "en"],
    [{ cookie: "tripshare-locale=vi", "accept-language": "en-US" }, "vi"],
    [{ cookie: "tripshare-locale=xx", "accept-language": "vi" }, "vi"],
  ])("%o → %s", (headers, locale) => {
    expect(requestLocale(new Headers(headers as Record<string, string>))).toBe(locale);
  });
});
