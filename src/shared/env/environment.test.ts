import { describe, expect, it } from "vitest";

import { EnvironmentValidationError } from "@/shared/env/core";
import { parseServerEnvironment } from "@/shared/env/schema";

describe("server environment validation", () => {
  it("uses the development default when NODE_ENV is absent", () => {
    expect(parseServerEnvironment({})).toEqual({ NODE_ENV: "development" });
  });

  it("reports the variable name without exposing its value", () => {
    const secretLikeValue = "production-with-secret-suffix";

    try {
      parseServerEnvironment({ NODE_ENV: secretLikeValue });
      throw new Error("Expected environment validation to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentValidationError);
      expect((error as Error).message).toContain("NODE_ENV");
      expect((error as Error).message).not.toContain(secretLikeValue);
    }
  });
});
