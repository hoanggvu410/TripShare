import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AppError, serializeHttpError } from "@/shared/http/errors";

describe("HTTP error serialization", () => {
  it("preserves an expected domain error in the shared envelope", () => {
    expect(
      serializeHttpError(
        new AppError({
          code: "TRIP_NOT_FOUND",
          message: "Trip not found.",
          status: 404,
        }),
      ),
    ).toEqual({
      status: 404,
      body: {
        error: {
          code: "TRIP_NOT_FOUND",
          message: "Trip not found.",
        },
      },
    });
  });

  it("keeps a 502 upstream failure as 502", () => {
    expect(
      serializeHttpError(
        new AppError({ code: "AI_DRAFT_FAILED", message: "Draft failed.", status: 502 }),
      ).status,
    ).toBe(502);
  });

  it("maps request-shape validation failures without returning rejected input", () => {
    const rejectedInput = "private-value";
    const result = z
      .object({ name: z.string().min(3) })
      .safeParse({ name: rejectedInput.slice(0, 1) });

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(serializeHttpError(result.error)).toEqual({
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
        },
      },
    });
    expect(JSON.stringify(serializeHttpError(result.error))).not.toContain(rejectedInput);
  });

  it("does not expose unexpected error messages or stacks", () => {
    const privateMessage = "database password was accidentally included";
    const serialized = serializeHttpError(new Error(privateMessage));

    expect(serialized).toEqual({
      status: 500,
      body: {
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred.",
        },
      },
    });
    expect(JSON.stringify(serialized)).not.toContain(privateMessage);
  });
});
