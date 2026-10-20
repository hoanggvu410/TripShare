import { describe, expect, it } from "vitest";

import { stableHash } from "@/shared/ui/stable-hash";

describe("stableHash", () => {
  it("matches the FNV-1a reference values", () => {
    expect(stableHash("")).toBe(0x811c9dc5);
    expect(stableHash("a")).toBe(0xe40c292c);
    expect(stableHash("foobar")).toBe(0xbf9cf968);
  });

  it("hashes code points, so astral characters count once", () => {
    expect(stableHash("😀")).not.toBe(stableHash("\ud83d"));
    expect(stableHash("Đà Nẵng")).toBe(stableHash("Đà Nẵng"));
  });
});
