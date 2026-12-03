import { z } from "zod";

import { AppError } from "@/shared/http/errors";

const canonicalIsoTimestamp = z.string().refine((value) => {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
});

const publicPlanCursorSchema = z
  .object({
    v: z.literal(1),
    publishedAt: canonicalIsoTimestamp,
    id: z.string().min(1),
  })
  .strict();

export interface PublicPlanCursor {
  publishedAt: Date;
  id: string;
}

/** Tạo lỗi con trỏ phân trang không hợp lệ. */
function invalidCursor(): AppError {
  return new AppError({
    code: "INVALID_CURSOR",
    message: "The pagination cursor is invalid.",
    status: 400,
  });
}

/** Mã hóa con trỏ phân trang plan công khai. */
export function encodePublicPlanCursor(cursor: PublicPlanCursor): string {
  return Buffer.from(
    JSON.stringify({ v: 1, publishedAt: cursor.publishedAt.toISOString(), id: cursor.id }),
    "utf8",
  ).toString("base64url");
}

/** Giải mã con trỏ dạng JSON và kiểm tra hợp lệ. */
function decodeJsonCursor<TSchema extends z.ZodType>(
  value: string,
  schema: TSchema,
): z.output<TSchema> {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw invalidCursor();

  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) throw invalidCursor();
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return schema.parse(JSON.parse(json) as unknown);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw invalidCursor();
  }
}

/** Mã hóa đối tượng thành con trỏ. */
function encodeJsonCursor(payload: object): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

/** Giải mã con trỏ phân trang plan công khai. */
export function decodePublicPlanCursor(value: string): PublicPlanCursor {
  const parsed = decodeJsonCursor(value, publicPlanCursorSchema);
  return { publishedAt: new Date(parsed.publishedAt), id: parsed.id };
}

// Plan 31 B-D7: "Most liked" pages. A v1 cursor is rejected here and a v2 cursor by the v1 decoder.
const publicPlanLikesCursorSchema = z
  .object({
    v: z.literal(2),
    sort: z.literal("likes"),
    likeCount: z.number().int().nonnegative(),
    id: z.string().min(1),
  })
  .strict();

export interface PublicPlanLikesCursor {
  likeCount: number;
  id: string;
}

/** Mã hóa con trỏ khi sắp xếp theo lượt thích. */
export function encodePublicPlanLikesCursor(cursor: PublicPlanLikesCursor): string {
  return encodeJsonCursor({ v: 2, sort: "likes", likeCount: cursor.likeCount, id: cursor.id });
}

/** Giải mã con trỏ khi sắp xếp theo lượt thích. */
export function decodePublicPlanLikesCursor(value: string): PublicPlanLikesCursor {
  const parsed = decodeJsonCursor(value, publicPlanLikesCursorSchema);
  return { likeCount: parsed.likeCount, id: parsed.id };
}

// Comment pages (plan 31 B-D11), newest first.
const publicCommentCursorSchema = z
  .object({
    v: z.literal(1),
    kind: z.literal("comment"),
    createdAt: canonicalIsoTimestamp,
    id: z.string().min(1),
  })
  .strict();

export interface PublicCommentCursor {
  createdAt: Date;
  id: string;
}

/** Mã hóa con trỏ phân trang bình luận. */
export function encodePublicCommentCursor(cursor: PublicCommentCursor): string {
  return encodeJsonCursor({
    v: 1,
    kind: "comment",
    createdAt: cursor.createdAt.toISOString(),
    id: cursor.id,
  });
}

/** Giải mã con trỏ phân trang bình luận. */
export function decodePublicCommentCursor(value: string): PublicCommentCursor {
  const parsed = decodeJsonCursor(value, publicCommentCursorSchema);
  return { createdAt: new Date(parsed.createdAt), id: parsed.id };
}
