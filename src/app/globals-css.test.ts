import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

// Top-level `@layer base { ... }` blocks; the file keeps their closing brace at column 0.
const baseLayers = [...css.matchAll(/^@layer base \{\n([\s\S]*?)^\}/gm)].map((match) => match[1]);
const outsideBaseLayers = css.replace(/^@layer base \{\n[\s\S]*?^\}/gm, "");

// Color tokens from the first `:root { ... }` block, resolved per scheme.
const rootBlock = /^:root \{\n([\s\S]*?)^\}/m.exec(css)?.[1] ?? "";
const declarations = new Map(
  [...rootBlock.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)].map((match) => [
    match[1],
    match[2].trim(),
  ]),
);

type Scheme = "light" | "dark";

function resolve(token: string, scheme: Scheme): string {
  const value = declarations.get(token);
  if (!value) throw new Error(`Unknown token --${token}`);
  const reference = /^var\(--([\w-]+)\)$/.exec(value);
  if (reference) return resolve(reference[1], scheme);
  const pair = /^light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)$/i.exec(value);
  if (pair) return scheme === "light" ? pair[1] : pair[2];
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  throw new Error(`--${token} is not a plain color: ${value}`);
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string, scheme: Scheme) {
  const a = luminance(resolve(foreground, scheme));
  const b = luminance(resolve(background, scheme));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// WCAG AA: 4.5:1 for body text, 3:1 for control borders.
const textPairs: Array<[string, string[]]> = [
  ["text", ["background", "surface", "surface-muted", "surface-raised"]],
  ["text-secondary", ["background", "surface", "surface-muted"]],
  ["text-muted", ["background", "surface", "surface-muted"]],
  ["primary", ["background", "surface", "surface-muted"]],
  ["primary-foreground", ["primary-fill", "primary-fill-hover"]],
  ["stamp", ["background", "surface", "surface-muted"]],
  ["board-foreground", ["board", "board-raised"]],
  ["board-muted", ["board", "board-raised"]],
  ["board-accent", ["board", "board-raised"]],
  ["board-chip-foreground", ["board-chip"]],
];

describe("globals.css", () => {
  it("sets the default border color in the base layer so border-color utilities can win", () => {
    // An unlayered rule beats every rule in @layer utilities, whatever its specificity, and
    // would turn every border-<color> class into --border.
    expect(baseLayers.some((block) => /border-color:\s*var\(--border\)/.test(block))).toBe(true);
    expect(outsideBaseLayers).not.toMatch(/border-color:/);
  });

  describe.each<Scheme>(["light", "dark"])("%s theme contrast", (scheme) => {
    it.each(textPairs.flatMap(([text, grounds]) => grounds.map((ground) => [text, ground])))(
      "--%s on --%s reaches 4.5:1",
      (text, ground) => {
        expect(contrast(text, ground, scheme)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.each(["background", "surface"])("--border-strong on --%s reaches 3:1", (ground) => {
      expect(contrast("border-strong", ground, scheme)).toBeGreaterThanOrEqual(3);
    });

    // Wave I: a filled primary button must stand out from the page and card it sits on.
    it.each(["background", "surface", "surface-muted"])(
      "--primary-fill on --%s reaches 3:1",
      (ground) => {
        expect(contrast("primary-fill", ground, scheme)).toBeGreaterThanOrEqual(3);
      },
    );
  });
});
