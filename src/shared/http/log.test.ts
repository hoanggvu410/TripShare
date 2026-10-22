import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AppError } from "@/shared/http/errors";
import { errorResponse } from "@/shared/http/route";

describe("unexpected error logging (M9-B1)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs one structured line for an unexpected error and still returns the safe 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = errorResponse(new Error("Connection reset"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
    });
    expect(log).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(log.mock.calls[0][0]));
    expect(line).toMatchObject({
      level: "error",
      event: "unexpected_server_error",
      name: "Error",
      message: "Connection reset",
    });
    expect(String(line.stack).split("\n").length).toBeLessThanOrEqual(12);
  });

  it("does not log expected errors", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    errorResponse(new AppError({ code: "FORBIDDEN", message: "No.", status: 403 }));
    errorResponse(z.string().safeParse(1).error);
    expect(log).not.toHaveBeenCalled();
  });

  it("logs non-Error throws without crashing", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(errorResponse("boom").status).toBe(500);
    expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({
      name: "string",
      message: "boom",
    });
  });
});
