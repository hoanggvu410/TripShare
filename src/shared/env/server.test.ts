import { afterEach, describe, expect, it, vi } from "vitest";

const { logUnexpectedError } = vi.hoisted(() => ({ logUnexpectedError: vi.fn() }));
vi.mock("@/shared/http/log", () => ({ logUnexpectedError }));

import { isPlanDraftEnabled } from "@/shared/env/server";

afterEach(() => {
  vi.unstubAllEnvs();
  logUnexpectedError.mockReset();
});

function stubAi(values: Record<string, string>) {
  for (const name of ["AI_API_KEY", "AI_PROVIDER", "AI_BASE_URL", "AI_MODEL"]) {
    vi.stubEnv(name, values[name] ?? "");
  }
}

describe("isPlanDraftEnabled (AI-01)", () => {
  it("is true only with a key", () => {
    stubAi({});
    expect(isPlanDraftEnabled()).toBe(false);
    stubAi({ AI_API_KEY: "key" });
    expect(isPlanDraftEnabled()).toBe(true);
  });

  it("hides the feature and logs when the AI settings are invalid", () => {
    stubAi({ AI_API_KEY: "key", AI_PROVIDER: "custom" });
    expect(isPlanDraftEnabled()).toBe(false);
    expect(logUnexpectedError).toHaveBeenCalledTimes(1);
    expect(logUnexpectedError.mock.calls[0]?.[1]).toEqual({ route: "env:ai" });
  });
});
