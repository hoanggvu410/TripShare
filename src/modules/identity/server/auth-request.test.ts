import { describe, expect, it } from "vitest";
import { z } from "zod";

import { emailOnlySchema } from "@/modules/identity/domain/validation";
import { AppError } from "@/shared/http/errors";
import { parseJsonBody } from "@/shared/http/route";

describe("auth JSON request parsing", () => {
  it("rejects malformed JSON with the locked error", async () => {
    const request = new Request("http://localhost/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{broken",
    });
    await expect(parseJsonBody(request, emailOnlySchema)).rejects.toMatchObject({
      code: "INVALID_JSON",
      status: 400,
    } satisfies Partial<AppError>);
  });

  it("rejects request bodies larger than 16 KiB", async () => {
    const request = new Request("http://localhost/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${"a".repeat(17_000)}@example.com` }),
    });
    await expect(parseJsonBody(request, emailOnlySchema)).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
      status: 413,
    } satisfies Partial<AppError>);
  });

  it("accepts a larger body only when the route raises maxBytes", async () => {
    const body = JSON.stringify({ email: `${"a".repeat(17_000)}@example.com` });
    const request = () =>
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
    const schema = z.object({ email: z.string() });
    await expect(parseJsonBody(request(), schema, { maxBytes: 32 * 1024 })).resolves.toEqual({
      email: `${"a".repeat(17_000)}@example.com`,
    });
    await expect(parseJsonBody(request(), schema, { maxBytes: 8 * 1024 })).rejects.toMatchObject({
      code: "REQUEST_TOO_LARGE",
    } satisfies Partial<AppError>);
  });
});
