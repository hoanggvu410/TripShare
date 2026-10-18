import { describe, expect, it } from "vitest";

import { EnvironmentValidationError } from "@/shared/env/core";
import {
  DEFAULT_GEOCODING_BASE_URL,
  parseGeocodingEnvironment,
  parseServerEnvironment,
} from "@/shared/env/schema";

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

describe("geocoding environment validation", () => {
  it("defaults to the public Photon endpoint when absent or empty", () => {
    expect(DEFAULT_GEOCODING_BASE_URL).toBe("https://photon.komoot.io");
    expect(parseGeocodingEnvironment({})).toEqual({
      GEOCODING_BASE_URL: "https://photon.komoot.io",
    });
    expect(parseGeocodingEnvironment({ GEOCODING_BASE_URL: "" })).toEqual({
      GEOCODING_BASE_URL: "https://photon.komoot.io",
    });
  });

  it("accepts a self-hosted http(s) base URL", () => {
    expect(
      parseGeocodingEnvironment({ GEOCODING_BASE_URL: "http://photon.internal:2322" }),
    ).toEqual({ GEOCODING_BASE_URL: "http://photon.internal:2322" });
  });

  it("rejects malformed or non-http URLs without exposing the value", () => {
    for (const value of ["not a url", "ftp://photon.example.com", "javascript:alert(1)"]) {
      try {
        parseGeocodingEnvironment({ GEOCODING_BASE_URL: value });
        throw new Error("Expected environment validation to fail.");
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toContain("GEOCODING_BASE_URL");
        expect((error as Error).message).not.toContain(value);
      }
    }
  });
});
