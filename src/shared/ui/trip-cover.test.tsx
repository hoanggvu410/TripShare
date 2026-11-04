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
        coverKey="santorini"
        destination="Hội An"
        size={800}
        className="aspect-video w-full"
      />,
    );
    const frame = frameOf(container);

    expect(frame).toHaveAttribute("data-cover-key", "santorini");
    expect(frame).toHaveAttribute("data-cover-state", "image");
    expect(frame).toHaveAttribute("aria-hidden", "true");
    const image = frame.querySelector("img");
    expect(pathOf(image)).toBe(coverImagePath("santorini", 800));
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(frame.querySelector("[data-tone]")).toBeNull();
  });

  it("uses the catalog alt text when it describes a banner", () => {
    const { container, getByRole } = render(
      <TripCover coverKey="coral-sea" destination="Hạ Long" size={1600} describe loading="eager" />,
    );

    const image = getByRole("img", { name: getCover("coral-sea")!.alt });
    expect(pathOf(image)).toBe(coverImagePath("coral-sea", 1600));
    expect(image).toHaveAttribute("loading", "eager");
    expect(frameOf(container)).not.toHaveAttribute("aria-hidden");
  });

  it("falls back to the destination marble in the same frame when the image fails", () => {
    const { container } = render(
      <TripCover
        coverKey="coral-sea"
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
    expect(frame).toHaveAttribute("data-cover-key", "coral-sea");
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

describe("TripCover with a photo (Wave D)", () => {
  const photo = {
    url: "https://photos.test/trips/t1/p1-abc.webp",
    width: 1600,
    height: 1200,
    caption: "Hội An lanterns",
  };

  it("shows the photo instead of the catalog cover", () => {
    const { container } = render(
      <TripCover coverKey="santorini" photo={photo} destination="Hội An" size={800} />,
    );
    const frame = frameOf(container);

    expect(frame).toHaveAttribute("data-cover-state", "image");
    expect(frame).toHaveAttribute("data-cover-source", "photo");
    expect(frame.querySelector("img")?.getAttribute("src")).toContain(photo.url);
  });

  it("uses the caption as the description of a banner and stays decorative otherwise", () => {
    const described = render(
      <TripCover coverKey={null} photo={photo} destination="Hội An" size={1600} describe />,
    );
    expect(described.getByRole("img", { name: "Hội An lanterns" })).toBeInTheDocument();
    described.unmount();

    const decorative = render(
      <TripCover coverKey={null} photo={photo} destination="Hội An" size={1600} />,
    );
    expect(frameOf(decorative.container)).toHaveAttribute("aria-hidden", "true");
  });

  it("shows a photo without a catalog key or caption", () => {
    const { container } = render(
      <TripCover
        coverKey={null}
        photo={{ ...photo, caption: null }}
        destination="Hội An"
        size={800}
        describe
      />,
    );
    const frame = frameOf(container);

    expect(frame).toHaveAttribute("data-cover-source", "photo");
    expect(frame.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("falls back to the catalog cover, then to the marble, when images fail", () => {
    const { container } = render(
      <TripCover coverKey="santorini" photo={photo} destination="Hội An" size={800} />,
    );
    const frame = frameOf(container);

    fireEvent.error(frame.querySelector("img")!);
    expect(frame).toHaveAttribute("data-cover-source", "catalog");
    expect(pathOf(frame.querySelector("img"))).toBe(coverImagePath("santorini", 800));

    fireEvent.error(frame.querySelector("img")!);
    expect(frame).toHaveAttribute("data-cover-state", "fallback");
    expect(frame).not.toHaveAttribute("data-cover-source");
    expect(frame.querySelector("[data-tone]")).not.toBeNull();
  });

  it("goes straight to the marble when the photo fails and there is no catalog cover", () => {
    const { container } = render(
      <TripCover coverKey={null} photo={photo} destination="Hội An" size={800} />,
    );
    const frame = frameOf(container);

    fireEvent.error(frame.querySelector("img")!);

    expect(frame).toHaveAttribute("data-cover-state", "fallback");
  });

  it("ignores a null photo", () => {
    const { container } = render(
      <TripCover coverKey="santorini" photo={null} destination="Hội An" size={800} />,
    );

    expect(frameOf(container)).toHaveAttribute("data-cover-source", "catalog");
  });
});
