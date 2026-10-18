import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

// Top-level `@layer base { ... }` blocks; the file keeps their closing brace at column 0.
const baseLayers = [...css.matchAll(/^@layer base \{\n([\s\S]*?)^\}/gm)].map((match) => match[1]);
const outsideBaseLayers = css.replace(/^@layer base \{\n[\s\S]*?^\}/gm, "");

describe("globals.css", () => {
  it("sets the default border color in the base layer so border-color utilities can win", () => {
    // An unlayered rule beats every rule in @layer utilities, whatever its specificity, and
    // would turn every border-<color> class into --border.
    expect(baseLayers.some((block) => /border-color:\s*var\(--border\)/.test(block))).toBe(true);
    expect(outsideBaseLayers).not.toMatch(/border-color:/);
  });
});
