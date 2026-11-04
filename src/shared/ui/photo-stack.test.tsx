import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PhotoStack } from "@/shared/ui/photo-stack";

const photos = [
  { url: "https://photos.test/a.webp", width: 1600, height: 1200, caption: "Hội An lanterns" },
  { url: "https://photos.test/b.webp", width: 1600, height: 1200, caption: null },
  { url: "https://photos.test/c.webp", width: 1600, height: 1200, caption: "Cao lầu" },
];

function Stack(props: Partial<React.ComponentProps<typeof PhotoStack>> = {}) {
  return (
    <PhotoStack
      photos={photos}
      label="Photos of Hội An"
      destination="Hội An"
      size="hero"
      {...props}
    />
  );
}

const button = () => screen.getByRole("button", { name: /Show next photo/ });
const topSource = (container: HTMLElement) =>
  container.querySelector("button img")?.getAttribute("src") ?? "";

interface FakeAnimation {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  onfinish: (() => void) | null;
  cancel: () => void;
}
let animations: FakeAnimation[];

beforeEach(() => {
  animations = [];
  // jsdom has no Element.animate; this fake records the call and finishes only when told.
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation: FakeAnimation = { keyframes, options, onfinish: null, cancel: vi.fn() };
      animations.push(animation);
      return animation;
    },
  });
});

afterEach(() => {
  delete (HTMLElement.prototype as { animate?: unknown }).animate;
  vi.restoreAllMocks();
});

const finishFlip = () => act(() => animations.at(-1)?.onfinish?.());

describe("PhotoStack", () => {
  it("is a plain print, not a button, for one photo", () => {
    render(<Stack photos={photos.slice(0, 1)} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "Photos of Hội An" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Hội An lanterns" })).toBeInTheDocument();
    expect(screen.queryByText(/\d \/ \d/)).not.toBeInTheDocument();
  });

  it("describes a captionless single photo by the stack label", () => {
    render(<Stack photos={[{ ...photos[0]!, caption: null }]} />);

    expect(screen.getByRole("img", { name: "Photos of Hội An" })).toBeInTheDocument();
  });

  it("starts on the first photo with a count and a labelled button", () => {
    const { container } = render(<Stack />);

    expect(button()).toHaveAccessibleName("Photo 1 of 3. Show next photo");
    expect(button()).toHaveAttribute("aria-roledescription", "photo stack");
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(topSource(container)).toContain("a.webp");
    expect(screen.getByText("Hội An lanterns", { selector: "span:not(.sr-only)" })).toBeVisible();
  });

  it("flips to the next photo on click and wraps around", async () => {
    const { container } = render(<Stack />);

    fireEvent.click(button());
    expect(button()).toHaveAccessibleName("Photo 2 of 3. Show next photo");
    expect(topSource(container)).toContain("b.webp");
    finishFlip();

    fireEvent.click(button());
    finishFlip();
    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");

    fireEvent.click(button());
    finishFlip();
    expect(button()).toHaveAccessibleName("Photo 1 of 3. Show next photo");
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("moves with the arrow keys, forward and back, wrapping at both ends", () => {
    render(<Stack />);

    fireEvent.keyDown(button(), { key: "ArrowRight" });
    finishFlip();
    expect(button()).toHaveAccessibleName("Photo 2 of 3. Show next photo");

    fireEvent.keyDown(button(), { key: "ArrowLeft" });
    finishFlip();
    fireEvent.keyDown(button(), { key: "ArrowLeft" });
    finishFlip();
    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");

    fireEvent.keyDown(button(), { key: "Home" });
    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");
  });

  it("lifts the old print off while the next one is already in place, and ignores taps meanwhile", () => {
    const { container } = render(<Stack />);

    fireEvent.click(button());
    expect(animations).toHaveLength(1);
    expect(container.querySelectorAll("button img")).toHaveLength(2);

    fireEvent.click(button());
    fireEvent.keyDown(button(), { key: "ArrowRight" });
    expect(button()).toHaveAccessibleName("Photo 2 of 3. Show next photo");
    expect(animations).toHaveLength(1);

    finishFlip();
    expect(container.querySelectorAll("button img")).toHaveLength(1);
    fireEvent.click(button());
    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");
  });

  it("flips with a lift and tilt, or only fades for reduced motion", () => {
    render(<Stack />);
    fireEvent.click(button());
    const [from, to] = animations[0]!.keyframes as Array<Record<string, string | number>>;
    expect(from?.transform).toBe("translateY(0) rotate(0deg)");
    expect(to?.transform).toBe("translateY(-14%) rotate(-6deg)");
    expect(animations[0]!.options.duration).toBe(380);
    finishFlip();

    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({ matches: query.includes("reduce"), media: query })),
    );
    fireEvent.click(button());
    const reduced = animations[1]!;
    expect(reduced.keyframes.every((frame) => !("transform" in frame))).toBe(true);
    expect(reduced.options.duration).toBe(150);
    vi.unstubAllGlobals();
  });

  it("moves on at once when the browser cannot animate", () => {
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
    const { container } = render(<Stack />);

    fireEvent.click(button());
    fireEvent.click(button());

    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");
    expect(container.querySelectorAll("button img")).toHaveLength(1);
  });

  it("shows the marble in the same frame when the current photo fails", () => {
    const { container } = render(<Stack />);
    const button0 = button();

    fireEvent.error(container.querySelector("button img")!);

    expect(button()).toBe(button0);
    expect(container.querySelector("button [data-tone]")).not.toBeNull();
    expect(container.querySelector("button img[src*='a.webp']")).toBeNull();
  });

  it("clamps to the last photo when the list shrinks", () => {
    const { rerender } = render(<Stack />);
    fireEvent.click(button());
    finishFlip();
    fireEvent.click(button());
    finishFlip();
    expect(button()).toHaveAccessibleName("Photo 3 of 3. Show next photo");

    rerender(<Stack photos={photos.slice(0, 2)} />);

    expect(button()).toHaveAccessibleName("Photo 2 of 2. Show next photo");
  });

  it("announces the caption of the visible photo politely", () => {
    const { container } = render(<Stack />);

    const live = container.querySelector("[aria-live='polite']");
    expect(live).toHaveTextContent("Hội An lanterns");
    fireEvent.click(button());
    finishFlip();
    expect(live).toHaveTextContent("");
  });

  it("uses smaller print padding for the compact size", () => {
    const { container } = render(<Stack size="compact" />);

    expect(container.querySelector("button .p-2")).not.toBeNull();
    expect(container.querySelector("button .p-3\\.5")).toBeNull();
  });

  it("renders nothing for an empty list instead of crashing", () => {
    const { container } = render(<Stack photos={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
