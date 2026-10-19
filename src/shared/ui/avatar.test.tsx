import { readFileSync } from "node:fs";
import path from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  Avatar,
  AvatarStack,
  DEFAULT_AVATAR_COUNT,
  avatarSeedHash,
  defaultAvatarSrc,
} from "@/shared/ui/avatar";

const AVATAR_PATH = /^\/avatars\/avatar-(0[1-9]|1[0-5])\.svg$/;

/** next/image re-assigns `img.src` after mount to replay early errors, which makes it absolute. */
function sourceOf(image: Element | null) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).href : null;
}

function resolved(src: string) {
  return new URL(src, window.location.href).href;
}

describe("defaultAvatarSrc", () => {
  it("is a stable 32-bit FNV-1a hash", () => {
    expect(avatarSeedHash("")).toBe(0x811c9dc5);
    expect(avatarSeedHash("a")).toBe(0xe40c292c);
    // 0xe40c292c % 15 = 10 and 0x811c9dc5 % 15 = 1.
    expect(defaultAvatarSrc("a")).toBe("/avatars/avatar-11.svg");
    expect(defaultAvatarSrc("")).toBe("/avatars/avatar-02.svg");
  });

  it("maps every seed, including an empty one, to one of the 15 files", () => {
    for (const seed of ["", " ", "Mai", "Nguyễn Văn An", "😀", "user-1"]) {
      expect(defaultAvatarSrc(seed)).toMatch(AVATAR_PATH);
    }
  });

  it("spreads ids across all 15 avatars", () => {
    const counts = new Map<string, number>();
    for (let index = 0; index < 1500; index += 1) {
      const src = defaultAvatarSrc(`cmgx${index.toString(36)}0000tripshare`);
      counts.set(src, (counts.get(src) ?? 0) + 1);
    }
    expect(counts.size).toBe(DEFAULT_AVATAR_COUNT);
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(50);
      expect(count).toBeLessThan(150);
    }
  });

  it("has a small, self-contained SVG for every index", () => {
    for (let number = 1; number <= DEFAULT_AVATAR_COUNT; number += 1) {
      const file = `avatar-${String(number).padStart(2, "0")}.svg`;
      const svg = readFileSync(path.join(process.cwd(), "public", "avatars", file), "utf8");
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 36 36"/);
      expect(svg.length).toBeLessThan(2048);
      expect(svg).not.toMatch(
        /<script|<style|<image|<foreignObject|href=|\son[a-z]+=|javascript:|data:/i,
      );
      expect(svg.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:|\/\//);
    }
  });
});

describe("Avatar", () => {
  it("shows the generated avatar for the seed as a decorative image and keeps the name", () => {
    const { container } = render(<Avatar name="Mai" seed="user-1" aria-hidden="true" />);
    const image = container.querySelector("img");
    expect(sourceOf(image)).toBe(resolved(defaultAvatarSrc("user-1")));
    expect(image).toHaveAttribute("alt", "");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstElementChild).toHaveAttribute("title", "Mai");
    expect(container.querySelector(".sr-only")).toHaveTextContent("Mai");
  });

  it("uses the name when there is no seed", () => {
    const { container } = render(<Avatar name="Linh Tran" />);
    expect(sourceOf(container.querySelector("img"))).toBe(resolved(defaultAvatarSrc("Linh Tran")));
  });

  it("prefers an explicit picture, then the generated avatar, then initials", () => {
    const { container } = render(
      <Avatar name="Linh Tran" seed="user-2" src="https://lh3.example.test/photo.jpg" />,
    );
    const picture = container.querySelector("img");
    expect(sourceOf(picture)).toBe("https://lh3.example.test/photo.jpg");
    expect(picture).toHaveAttribute("alt", "Linh Tran");

    fireEvent.error(picture!);
    const generated = container.querySelector("img");
    expect(sourceOf(generated)).toBe(resolved(defaultAvatarSrc("user-2")));
    expect(generated).toHaveAttribute("alt", "");

    fireEvent.error(generated!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent("LT");
    expect(container.querySelector(".sr-only")).toHaveTextContent("Linh Tran");
  });
});

describe("AvatarStack", () => {
  it("passes seeds through and keeps the +N overflow", () => {
    const people = ["a", "b", "c", "d", "e", "f"].map((id) => ({ name: `Person ${id}`, seed: id }));
    const { container } = render(<AvatarStack people={people} max={4} />);
    expect(screen.getByLabelText("6 trip members")).toBeInTheDocument();
    expect(Array.from(container.querySelectorAll("img"), sourceOf)).toEqual(
      ["a", "b", "c", "d"].map((seed) => resolved(defaultAvatarSrc(seed))),
    );
    expect(screen.getByText("+2")).toBeInTheDocument();
  });
});
