import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { coverImagePath, getCover } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";
import { TripCover } from "@/shared/ui/trip-cover";

/** next/image re-assigns `img.src` after mount to replay early errors, which makes it absolute. */
function pathOf(image: Element | null) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

function frameOf(container: HTMLElement) {
  return container.firstElementChild as HTMLElement;
}

describe("TripCover", () => {
  it("loads the requested catalog size as a decorative image by default", () => {
    const { container } = render(
      <TripCover
        coverKey="old-town"
        destination="Hội An"
        size={800}
        className="aspect-video w-full"
      />,
    );
    const frame = frameOf(container);

    expect(frame).toHaveAttribute("data-cover-key", "old-town");
    expect(frame).toHaveAttribute("data-cover-state", "image");
    expect(frame).toHaveAttribute("aria-hidden", "true");
    const image = frame.querySelector("img");
    expect(pathOf(image)).toBe(coverImagePath("old-town", 800));
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(frame.querySelector("[data-tone]")).toBeNull();
  });

  it("uses the catalog alt text when it describes a banner", () => {
    const { container, getByRole } = render(
      <TripCover
        coverKey="ha-long-bay"
        destination="Hạ Long"
        size={1600}
        describe
        loading="eager"
      />,
    );

    const image = getByRole("img", { name: getCover("ha-long-bay")!.alt });
    expect(pathOf(image)).toBe(coverImagePath("ha-long-bay", 1600));
    expect(image).toHaveAttribute("loading", "eager");
    expect(frameOf(container)).not.toHaveAttribute("aria-hidden");
  });

  it("falls back to the destination marble in the same frame when the image fails", () => {
    const { container } = render(
      <TripCover
        coverKey="ha-long-bay"
        destination="Hạ Long"
        size={1600}
        describe
        className="aspect-video w-full"
      />,
    );
    const frame = frameOf(container);
    const frameClasses = frame.className;

    fireEvent.error(frame.querySelector("img")!);

    expect(frameOf(container)).toBe(frame);
    expect(frame.className).toBe(frameClasses);
    expect(frame).toHaveAttribute("data-cover-state", "fallback");
    expect(frame).toHaveAttribute("data-cover-key", "ha-long-bay");
    // The marble is decorative, so the frame no longer exposes the photo description.
    expect(frame).toHaveAttribute("aria-hidden", "true");
    const mark = frame.querySelector("[data-tone]");
    expect(mark).toHaveClass("absolute", "inset-0", "size-full");
    expect(pathOf(mark!.querySelector("img"))).toBe(destinationCoverSrc("Hạ Long"));
  });

  it.each([null, undefined, "no-longer-in-catalog", "OLD-TOWN"])(
    "shows the marble without requesting a photo for %s",
    (coverKey) => {
      const { container } = render(
        <TripCover coverKey={coverKey} destination="Kyoto, Japan" size={800} />,
      );
      const frame = frameOf(container);

      expect(frame).toHaveAttribute("data-cover-state", "fallback");
      expect(frame).not.toHaveAttribute("data-cover-key");
      const images = Array.from(frame.querySelectorAll("img"), (image) => pathOf(image));
      expect(images).toEqual([destinationCoverSrc("Kyoto, Japan")]);
    },
  );
});
