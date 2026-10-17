import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  DESTINATION_TONES,
  DestinationMark,
  destinationInitials,
  destinationToneIndex,
} from "@/shared/ui/destination-mark";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("destinationInitials", () => {
  it("uses the first place and keeps Vietnamese letters", () => {
    expect(destinationInitials("Đà Nẵng & Hội An, Việt Nam")).toBe("ĐN");
    expect(destinationInitials("Hà Giang")).toBe("HG");
    expect(destinationInitials("Kyoto, Japan")).toBe("KY");
    expect(destinationInitials("Paris, France")).toBe("PA");
    expect(destinationInitials("  ")).toBe("?");
  });
});

describe("destinationToneIndex", () => {
  it("is stable for the same destination regardless of case and spacing", () => {
    expect(destinationToneIndex("Đà Nẵng & Hội An, Việt Nam")).toBe(
      destinationToneIndex("  đà nẵng & hội an, việt nam "),
    );
  });

  it("stays inside the palette", () => {
    for (const destination of ["Kyoto, Japan", "Paris, France", "Hà Giang", "Sa Pa", ""]) {
      const index = destinationToneIndex(destination);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(DESTINATION_TONES.length);
    }
  });
});

describe("DESTINATION_TONES", () => {
  it("meets WCAG AA contrast for normal text", () => {
    for (const tone of DESTINATION_TONES) {
      expect(contrast(tone.background, tone.foreground)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("DestinationMark", () => {
  it("is decorative and renders the initials", () => {
    const { container } = render(<DestinationMark destination="Hội An" />);
    const mark = container.firstElementChild!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveTextContent("HA");
  });
});
