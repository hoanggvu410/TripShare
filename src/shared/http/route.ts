import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";

import { AppError, serializeHttpError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";

export const DEFAULT_MAX_JSON_BODY_BYTES = 16 * 1024;

export interface ParseJsonBodyOptions {
  /** Raise only for a route whose validated body can legitimately be larger (AI-01 drafts). */
  maxBytes?: number;
}

/** Đọc thân yêu cầu có giới hạn dung lượng. */
async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalLength += value.byteLength;
    if (totalLength > maxBytes) {
      await reader.cancel();
      throw new AppError({
        code: "REQUEST_TOO_LARGE",
        message: "Request body is too large.",
        status: 413,
      });
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** For routes whose body is a file (Wave D photos): the raw bytes, at most `maxBytes` (else 413). */
/** Đọc thân yêu cầu dạng byte. */
export async function readLimitedBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  return readLimitedBody(request, maxBytes);
}

/** Đọc và kiểm tra JSON của yêu cầu. */
export async function parseJsonBody<TSchema extends ZodType>(
  request: Request,
  schema: TSchema,
  { maxBytes = DEFAULT_MAX_JSON_BODY_BYTES }: ParseJsonBodyOptions = {},
): Promise<z.output<TSchema>> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    throw new AppError({
      code: "INVALID_JSON",
      message: "A valid JSON request body is required.",
      status: 400,
    });
  }

  const encodedBody = await readLimitedBody(request, maxBytes);
  let body: unknown;

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(encodedBody);
    body = JSON.parse(text) as unknown;
  } catch {
    throw new AppError({
      code: "INVALID_JSON",
      message: "A valid JSON request body is required.",
      status: 400,
    });
  }

  return schema.parse(body);
}

/** Đổi lỗi thành phản hồi API. */
export function errorResponse(error: unknown): NextResponse {
  const serialized = serializeHttpError(error);
  // Expected errors (AppError, validation) are part of the API contract; only log the rest.
  if (serialized.status === 500) logUnexpectedError(error);
  const retryAfter = error instanceof AppError ? error.retryAfterSeconds : undefined;
  return NextResponse.json(serialized.body, {
    status: serialized.status,
    ...(retryAfter ? { headers: { "retry-after": String(retryAfter) } } : {}),
  });
}
