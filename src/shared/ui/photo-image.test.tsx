import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/env/public", () => ({
  publicEnvironment: { photoImageHost: "store1.public.blob.vercel-storage.com" },
}));

import { PhotoImage, canResizePhoto, preloadPhoto } from "@/shared/ui/photo-image";

const photo = "https://store1.public.blob.vercel-storage.com/trips/p1-abc.webp";
const image = () => screen.getByRole("img", { name: "Lanterns" });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("canResizePhoto", () => {
  it.each([
    [photo, true],
    ["http://store1.public.blob.vercel-storage.com/trips/p1.webp", false],
    ["https://store2.public.blob.vercel-storage.com/trips/p1.webp", false],
    [`${photo}?download=1`, false],
    ["/api/v1/dev-photos/trips/p1.webp", false],
    ["not a url", false],
  ])("%s → %s", (url, expected) => {
    expect(canResizePhoto(url)).toBe(expected);
  });

  it("resizes nothing when no photo store is configured", () => {
    expect(canResizePhoto(photo, "")).toBe(false);
  });
});

describe("PhotoImage", () => {
  it("asks for a resized copy, then the original, and only then reports the failure", () => {
    const onError = vi.fn();
    render(<PhotoImage src={photo} alt="Lanterns" sizes="88px" onError={onError} />);

    expect(image().getAttribute("srcset")).toContain("/_next/image?url=");
    expect(image()).toHaveAttribute("sizes", "88px");

    fireEvent.error(image());
    expect(onError).not.toHaveBeenCalled();
    expect(image()).toHaveAttribute("src", photo);
    expect(image()).not.toHaveAttribute("srcset");

    fireEvent.error(image());
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("loads a photo from elsewhere as it is", () => {
    render(<PhotoImage src="https://photos.test/a.webp" alt="Lanterns" sizes="88px" />);

    expect(image()).toHaveAttribute("src", "https://photos.test/a.webp");
  });

  it("tries the resized copy again for the next photo after one failed", () => {
    const { rerender } = render(<PhotoImage src={photo} alt="Lanterns" sizes="88px" />);
    fireEvent.error(image());

    rerender(<PhotoImage src={photo.replace("p1", "p2")} alt="Lanterns" sizes="88px" />);

    expect(image().getAttribute("srcset")).toContain("p2-abc.webp");
  });
});

describe("preloadPhoto", () => {
  it("warms the same resized files the frame will ask for", () => {
    const made: { sizes?: string; srcset?: string; src?: string }[] = [];
    vi.stubGlobal(
      "Image",
      class {
        sizes?: string;
        srcset?: string;
        src?: string;
        constructor() {
          made.push(this);
        }
      },
    );

    preloadPhoto(photo, "20rem");
    preloadPhoto("https://photos.test/b.webp", "20rem");

    expect(made[0]).toMatchObject({ sizes: "20rem" });
    expect(made[0]?.srcset).toContain("/_next/image?url=");
    expect(made[1]?.src).toBe("https://photos.test/b.webp");
    expect(made[1]?.srcset).toBeUndefined();
  });
});
