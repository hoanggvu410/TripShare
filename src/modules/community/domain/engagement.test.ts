import { describe, expect, it } from "vitest";

import {
  DELETED_USER_NAME,
  FALLBACK_USER_NAME,
  PUBLIC_COMMENT_MAX_LENGTH,
  PUBLIC_COMMENT_PAGE_MAX,
  PUBLIC_COMMENT_PAGE_SIZE,
  PUBLIC_PLAN_SORTS,
  formatEngagementCount,
  isBotUserAgent,
  publicCommentAuthorName,
} from "@/modules/community/domain/engagement";

describe("engagement constants", () => {
  it("matches plan 31", () => {
    expect(PUBLIC_COMMENT_MAX_LENGTH).toBe(1000);
    expect(PUBLIC_COMMENT_PAGE_SIZE).toBe(20);
    expect(PUBLIC_COMMENT_PAGE_MAX).toBe(50);
    expect(PUBLIC_PLAN_SORTS).toEqual(["newest", "likes"]);
    expect(DELETED_USER_NAME).toBe("Deleted user");
    expect(FALLBACK_USER_NAME).toBe("Traveler");
  });
});

describe("isBotUserAgent", () => {
  it.each([null, undefined, "", "   "])("treats an empty user agent (%j) as a bot", (value) => {
    expect(isBotUserAgent(value)).toBe(true);
  });

  it.each([
    "Googlebot/2.1 (+http://www.google.com/bot.html)",
    "curl/8.4.0",
    "facebookexternalhit/1.1",
    "python-requests/2.31.0",
  ])("flags %s", (userAgent) => {
    expect(isBotUserAgent(userAgent)).toBe(true);
  });

  it.each([
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
  ])("counts real browsers (%#)", (userAgent) => {
    expect(isBotUserAgent(userAgent)).toBe(false);
  });
});

describe("publicCommentAuthorName", () => {
  it("shows Deleted user for DELETED accounts even when a name is stored", () => {
    expect(publicCommentAuthorName("DELETED", "Lan")).toEqual({
      name: "Deleted user",
      deleted: true,
    });
  });

  it("falls back to Traveler for a blank name", () => {
    expect(publicCommentAuthorName("ACTIVE", "  ")).toEqual({ name: "Traveler", deleted: false });
    expect(publicCommentAuthorName("ACTIVE", null)).toEqual({ name: "Traveler", deleted: false });
  });

  it("keeps the name of other accounts", () => {
    expect(publicCommentAuthorName("BANNED", "Lan")).toEqual({ name: "Lan", deleted: false });
  });
});

describe("formatEngagementCount", () => {
  it("formats small and large counts compactly", () => {
    expect(formatEngagementCount(0)).toBe("0");
    expect(formatEngagementCount(999)).toBe("999");
    expect(formatEngagementCount(1000)).toBe("1K");
    expect(formatEngagementCount(1250)).toBe("1.3K");
    expect(formatEngagementCount(15300)).toBe("15.3K");
  });
});
