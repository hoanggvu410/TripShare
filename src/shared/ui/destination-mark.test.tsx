import { readFileSync } from "node:fs";
import path from "node:path";

import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  DESTINATION_TONES,
  DestinationMark,
  TRIP_COVER_COUNT,
  destinationCoverSrc,
  destinationToneIndex,
} from "@/shared/ui/destination-mark";

const COVER_PATH = /^\/trip-covers\/cover-(0[1-9]|1[0-5])\.svg$/;

/** next/image re-assigns `img.src` after mount to replay early errors, which makes it absolute. */
function pathOf(image: Element | null) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

describe("destinationCoverSrc", () => {
  it("is stable for the same destination regardless of case, spacing and Unicode form", () => {
    expect(destinationCoverSrc("Đà Nẵng & Hội An, Việt Nam")).toBe(
      destinationCoverSrc("  đà nẵng & hội an, việt nam "),
    );
    expect(destinationCoverSrc("Hội An")).toBe(destinationCoverSrc("Hội An".normalize("NFD")));
  });

  it("maps every destination, including an empty one, to one of the 15 covers", () => {
    for (const destination of ["Kyoto, Japan", "Paris, France", "Hà Giang", "Sa Pa", "", "  "]) {
      expect(destinationCoverSrc(destination)).toMatch(COVER_PATH);
    }
  });

  it("spreads destinations across all 15 covers", () => {
    const covers = new Set(
      Array.from({ length: 600 }, (_, index) => destinationCoverSrc(`Destination ${index}`)),
    );
    expect(covers.size).toBe(TRIP_COVER_COUNT);
  });

  it("has a small, square, self-contained SVG for every cover", () => {
    for (let number = 1; number <= TRIP_COVER_COUNT; number += 1) {
      const file = `cover-${String(number).padStart(2, "0")}.svg`;
      const svg = readFileSync(path.join(process.cwd(), "public", "trip-covers", file), "utf8");
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 80 80"/);
      expect(svg.length).toBeLessThan(2048);
      expect(svg).not.toMatch(
        /<script|<style|<image|<foreignObject|href=|\son[a-z]+=|javascript:|data:/i,
      );
      expect(svg.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:|\/\//);
      expect(svg.match(/url\([^)]*\)/g)?.every((ref) => /^url\(#[mf]\)$/.test(ref))).toBe(true);
    }
  });
});

describe("destinationToneIndex", () => {
  it("stays inside the palette and matches case-insensitively", () => {
    for (const destination of ["Kyoto, Japan", "Paris, France", "Hà Giang", "Sa Pa", ""]) {
      const index = destinationToneIndex(destination);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(DESTINATION_TONES.length);
    }
    expect(destinationToneIndex("Hà Giang")).toBe(destinationToneIndex(" HÀ GIANG"));
  });
});

describe("DestinationMark", () => {
  it("is a decorative cover image with no initials", () => {
    const { container } = render(<DestinationMark destination="Hội An" />);
    const mark = container.firstElementChild!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveTextContent("");
    const image = mark.querySelector("img");
    expect(pathOf(image)).toBe(destinationCoverSrc("Hội An"));
    expect(image).toHaveAttribute("alt", "");
  });

  it("keeps the colour block, still without initials, when the cover fails to load", () => {
    const { container } = render(<DestinationMark destination="Hội An" size="lg" />);
    const mark = container.firstElementChild as HTMLElement;
    fireEvent.error(mark.querySelector("img")!);
    expect(mark.querySelector("img")).toBeNull();
    expect(mark).toHaveTextContent("");
    const tone = DESTINATION_TONES[destinationToneIndex("Hội An")];
    expect(mark).toHaveAttribute("data-tone", tone.name);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tone.background.slice(i, i + 2), 16));
    expect(mark.style.backgroundColor).toBe(`rgb(${r}, ${g}, ${b})`);
  });
});
