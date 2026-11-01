import { describe, expect, it } from "vitest";

import {
  decodePublicCommentCursor,
  decodePublicPlanCursor,
  decodePublicPlanLikesCursor,
  encodePublicCommentCursor,
  encodePublicPlanCursor,
  encodePublicPlanLikesCursor,
} from "@/modules/community/domain/cursor";
import {
  createPublicCommentSchema,
  publicCommentListQuerySchema,
  publicPlanListQuerySchema,
} from "@/modules/community/domain/validation";

const invalidCursor = expect.objectContaining({ code: "INVALID_CURSOR", status: 400 });

function raw(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("Wave B list query", () => {
  it("defaults sort to newest and accepts likes", () => {
    expect(publicPlanListQuerySchema.parse({}).sort).toBe("newest");
    expect(publicPlanListQuerySchema.parse({ sort: "likes" }).sort).toBe("likes");
  });

  it("rejects unknown sorts", () => {
    expect(() => publicPlanListQuerySchema.parse({ sort: "popular" })).toThrow();
  });
});

describe("Wave B comment schemas", () => {
  it("trims content and enforces 1–1000 characters", () => {
    expect(createPublicCommentSchema.parse({ content: "  hi  " })).toEqual({ content: "hi" });
    expect(createPublicCommentSchema.parse({ content: "x".repeat(1000) }).content).toHaveLength(
      1000,
    );
    for (const input of [
      { content: "" },
      { content: "   " },
      { content: "x".repeat(1001) },
      { content: "ok", extra: true },
      {},
    ]) {
      expect(() => createPublicCommentSchema.parse(input)).toThrow();
    }
  });

  it("lists 20 comments by default and at most 50", () => {
    expect(publicCommentListQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(publicCommentListQuerySchema.parse({ limit: "50", cursor: "abc" })).toEqual({
      limit: 50,
      cursor: "abc",
    });
    expect(() => publicCommentListQuerySchema.parse({ limit: "51" })).toThrow();
    expect(() => publicCommentListQuerySchema.parse({ limit: "0" })).toThrow();
    expect(() => publicCommentListQuerySchema.parse({ extra: "1" })).toThrow();
  });
});

describe("Wave B cursors", () => {
  it("round-trips the likes cursor", () => {
    const encoded = encodePublicPlanLikesCursor({ likeCount: 7, id: "plan_1" });
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodePublicPlanLikesCursor(encoded)).toEqual({ likeCount: 7, id: "plan_1" });
    expect(
      decodePublicPlanLikesCursor(encodePublicPlanLikesCursor({ likeCount: 0, id: "a" })),
    ).toEqual({ likeCount: 0, id: "a" });
  });

  it("round-trips the comment cursor", () => {
    const createdAt = new Date("2026-11-03T01:02:03.004Z");
    const encoded = encodePublicCommentCursor({ createdAt, id: "c1" });
    expect(decodePublicCommentCursor(encoded)).toEqual({ createdAt, id: "c1" });
  });

  it("keeps the three cursor kinds apart", () => {
    const planCursor = encodePublicPlanCursor({
      publishedAt: new Date("2026-10-06T01:02:03.004Z"),
      id: "p",
    });
    const likesCursor = encodePublicPlanLikesCursor({ likeCount: 1, id: "p" });
    const commentCursor = encodePublicCommentCursor({
      createdAt: new Date("2026-10-06T01:02:03.004Z"),
      id: "c",
    });

    expect(() => decodePublicPlanLikesCursor(planCursor)).toThrowError(invalidCursor);
    expect(() => decodePublicPlanCursor(likesCursor)).toThrowError(invalidCursor);
    expect(() => decodePublicPlanCursor(commentCursor)).toThrowError(invalidCursor);
    expect(() => decodePublicCommentCursor(planCursor)).toThrowError(invalidCursor);
    expect(() => decodePublicCommentCursor(likesCursor)).toThrowError(invalidCursor);
    expect(() => decodePublicPlanLikesCursor(commentCursor)).toThrowError(invalidCursor);
  });

  it("rejects malformed likes and comment cursors", () => {
    for (const value of [
      "",
      "not+base64url",
      raw({ v: 2, sort: "likes", likeCount: -1, id: "x" }),
      raw({ v: 2, sort: "likes", likeCount: 1.5, id: "x" }),
      raw({ v: 2, sort: "likes", likeCount: 1, id: "" }),
      raw({ v: 2, sort: "likes", likeCount: 1, id: "x", extra: true }),
    ]) {
      expect(() => decodePublicPlanLikesCursor(value)).toThrowError(invalidCursor);
    }
    for (const value of [
      raw({ v: 1, kind: "comment", createdAt: "2026-10-06T01:02:03Z", id: "x" }),
      raw({ v: 1, kind: "comment", createdAt: "2026-10-06T01:02:03.004Z", id: "" }),
      raw({ v: 1, kind: "comment", createdAt: "2026-10-06T01:02:03.004Z", id: "x", extra: 1 }),
    ]) {
      expect(() => decodePublicCommentCursor(value)).toThrowError(invalidCursor);
    }
  });
});
