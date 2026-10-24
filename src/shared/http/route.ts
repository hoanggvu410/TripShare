import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";

import { AppError, serializeHttpError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";

const MAX_JSON_BODY_BYTES = 16 * 1024;

async function readLimitedBody(request: Request): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalLength += value.byteLength;
    if (totalLength > MAX_JSON_BODY_BYTES) {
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

export async function parseJsonBody<TSchema extends ZodType>(
  request: Request,
  schema: TSchema,
): Promise<z.output<TSchema>> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    throw new AppError({
      code: "INVALID_JSON",
      message: "A valid JSON request body is required.",
      status: 400,
    });
  }

  const encodedBody = await readLimitedBody(request);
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
