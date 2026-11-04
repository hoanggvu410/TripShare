import { describe, expect, it } from "vitest";

import { EnvironmentValidationError } from "@/shared/env/core";
import {
  AI_PROVIDERS,
  DEFAULT_AI_PROVIDER,
  DEFAULT_GEOCODING_BASE_URL,
  parseAiEnvironment,
  parsePhotoEnvironment,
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

describe("AI environment validation (AI-01)", () => {
  it("is disabled by default: no key, provider gemini, no URL or model override", () => {
    expect(DEFAULT_AI_PROVIDER).toBe("gemini");
    expect(parseAiEnvironment({})).toEqual({ AI_PROVIDER: "gemini" });
    expect(
      parseAiEnvironment({ AI_API_KEY: "", AI_PROVIDER: "", AI_BASE_URL: "", AI_MODEL: "" }),
    ).toEqual({ AI_PROVIDER: "gemini" });
  });

  it("accepts every provider and optional overrides", () => {
    for (const provider of AI_PROVIDERS.filter((value) => value !== "custom")) {
      expect(parseAiEnvironment({ AI_API_KEY: "key", AI_PROVIDER: provider })).toEqual({
        AI_API_KEY: "key",
        AI_PROVIDER: provider,
      });
    }
    expect(
      parseAiEnvironment({
        AI_API_KEY: "key",
        AI_PROVIDER: "groq",
        AI_BASE_URL: "https://proxy.example/v1",
        AI_MODEL: "some-model",
      }),
    ).toEqual({
      AI_API_KEY: "key",
      AI_PROVIDER: "groq",
      AI_BASE_URL: "https://proxy.example/v1",
      AI_MODEL: "some-model",
    });
  });

  it("requires AI_BASE_URL and AI_MODEL for the custom provider", () => {
    expect(
      parseAiEnvironment({
        AI_PROVIDER: "custom",
        AI_BASE_URL: "http://localhost:11434/v1",
        AI_MODEL: "local",
      }),
    ).toEqual({
      AI_PROVIDER: "custom",
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_MODEL: "local",
    });
    for (const [input, missing] of [
      [{ AI_PROVIDER: "custom", AI_MODEL: "local" }, ["AI_BASE_URL"]],
      [{ AI_PROVIDER: "custom", AI_BASE_URL: "https://proxy.example/v1" }, ["AI_MODEL"]],
      [{ AI_PROVIDER: "custom", AI_BASE_URL: "", AI_MODEL: "" }, ["AI_BASE_URL", "AI_MODEL"]],
    ] as const) {
      try {
        parseAiEnvironment(input);
        throw new Error("Expected environment validation to fail.");
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as EnvironmentValidationError).variables).toEqual(missing);
      }
    }
  });

  it("rejects an unknown provider or a bad URL without exposing values", () => {
    for (const [input, variable, value] of [
      [{ AI_PROVIDER: "anthropic-secret" }, "AI_PROVIDER", "anthropic-secret"],
      [{ AI_BASE_URL: "ftp://secret.example" }, "AI_BASE_URL", "ftp://secret.example"],
      [{ AI_BASE_URL: "not a url" }, "AI_BASE_URL", "not a url"],
    ] as const) {
      try {
        parseAiEnvironment(input);
        throw new Error("Expected environment validation to fail.");
      } catch (error) {
        expect(error).toBeInstanceOf(EnvironmentValidationError);
        expect((error as Error).message).toContain(variable);
        expect((error as Error).message).not.toContain(value);
      }
    }
  });
});

describe("photo environment validation (Wave D)", () => {
  it("is off by default and treats empty values as absent", () => {
    expect(parsePhotoEnvironment({})).toEqual({});
    expect(parsePhotoEnvironment({ BLOB_READ_WRITE_TOKEN: "", PHOTO_STORAGE_DRIVER: "" })).toEqual(
      {},
    );
  });

  it("accepts the two drivers and a token", () => {
    expect(
      parsePhotoEnvironment({ BLOB_READ_WRITE_TOKEN: "t", PHOTO_STORAGE_DRIVER: "blob" }),
    ).toEqual({
      BLOB_READ_WRITE_TOKEN: "t",
      PHOTO_STORAGE_DRIVER: "blob",
    });
    expect(parsePhotoEnvironment({ PHOTO_STORAGE_DRIVER: "local" })).toEqual({
      PHOTO_STORAGE_DRIVER: "local",
    });
  });

  it("rejects an unknown driver by name without exposing the value", () => {
    expect(() => parsePhotoEnvironment({ PHOTO_STORAGE_DRIVER: "s3-secret" })).toThrowError(
      /PHOTO_STORAGE_DRIVER/,
    );
    try {
      parsePhotoEnvironment({ PHOTO_STORAGE_DRIVER: "s3-secret" });
    } catch (error) {
      expect(String(error)).not.toContain("s3-secret");
    }
  });
});
