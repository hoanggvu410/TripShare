import { describe, expect, it } from "vitest";

import { isAllowedMutationOrigin } from "@/shared/http/origin";

describe("custom mutation origin policy", () => {
  it("accepts only the exact configured origin", () => {
    expect(
      isAllowedMutationOrigin("https://tripshare.example", "https://tripshare.example/app"),
    ).toBe(true);
    expect(isAllowedMutationOrigin("https://evil.example", "https://tripshare.example")).toBe(
      false,
    );
    expect(isAllowedMutationOrigin(null, "https://tripshare.example")).toBe(false);
  });
});
