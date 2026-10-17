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

function invalidCursor(): AppError {
  return new AppError({
    code: "INVALID_CURSOR",
    message: "The pagination cursor is invalid.",
    status: 400,
  });
}

export function encodePublicPlanCursor(cursor: PublicPlanCursor): string {
  return Buffer.from(
    JSON.stringify({ v: 1, publishedAt: cursor.publishedAt.toISOString(), id: cursor.id }),
    "utf8",
  ).toString("base64url");
}

export function decodePublicPlanCursor(value: string): PublicPlanCursor {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw invalidCursor();

  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) throw invalidCursor();
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = publicPlanCursorSchema.parse(JSON.parse(json) as unknown);
    return { publishedAt: new Date(parsed.publishedAt), id: parsed.id };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw invalidCursor();
  }
}
