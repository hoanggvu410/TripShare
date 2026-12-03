/** Mirrors the Prisma `UserStatus` enum; domain files stay importable from client components. */
export type AccountStatus = "ACTIVE" | "DELETED" | "BANNED";

/** Plan 31 B-D9: plain-text comments, counted after trim in UTF-16 units (like `maxLength`). */
export const PUBLIC_COMMENT_MAX_LENGTH = 1000;
export const PUBLIC_COMMENT_PAGE_SIZE = 20;
export const PUBLIC_COMMENT_PAGE_MAX = 50;

/** Plan 31 B-D12. */
export const DELETED_USER_NAME = "Deleted user";
export const FALLBACK_USER_NAME = "Traveler";

/** Plan 31 B-D7. `newest` is the default and is omitted from URLs. */
export const PUBLIC_PLAN_SORTS = ["newest", "likes"] as const;
export type PublicPlanSort = (typeof PUBLIC_PLAN_SORTS)[number];

/**
 * Crawlers, link previews and scripted HTTP clients (plan 31 B-D2). Playwright's
 * "HeadlessChrome" is deliberately not matched so E2E can count a view.
 */
export const BOT_USER_AGENT =
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|curl|wget|python-requests|httpclient|axios|node-fetch|go-http-client|okhttp|java\//i;

/** Nhận biết trình duyệt tự động (bot) để không tính lượt xem. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return !userAgent?.trim() || BOT_USER_AGENT.test(userAgent);
}

/** Display name of a comment author (plan 31 B-D5, B-D12). */
/** Tên hiển thị của người bình luận, kể cả tài khoản đã xóa. */
export function publicCommentAuthorName(
  status: AccountStatus,
  name: string | null,
): { name: string; deleted: boolean } {
  if (status === "DELETED") return { name: DELETED_USER_NAME, deleted: true };
  return { name: name?.trim() || FALLBACK_USER_NAME, deleted: false };
}

const compactCount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** 999 → "999", 1200 → "1.2K", 15300 → "15.3K". Screen-reader labels use the exact number. */
/** Rút gọn số tương tác (1200 thành 1.2K). */
export function formatEngagementCount(count: number): string {
  return compactCount.format(count);
}
