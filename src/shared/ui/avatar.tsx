"use client";

import * as React from "react";
import Image from "next/image";
import { cva, type VariantProps } from "class-variance-authority";

import { cn, getInitials } from "@/shared/utils";

const avatarVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-primary-soft font-bold text-primary",
  {
    variants: {
      size: {
        sm: "size-7 text-[10px]",
        default: "size-9 text-xs",
        lg: "size-12 text-sm",
        xl: "size-16 text-lg",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

/** Number of generated avatars in `public/avatars/` (`avatar-01.svg` … `avatar-15.svg`). */
export const DEFAULT_AVATAR_COUNT = 15;

/** 32-bit FNV-1a over UTF-16 code units: the same value on every run, browser and server. */
export function avatarSeedHash(seed: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Generated avatar for a person: `avatar-NN.svg` with `NN = hash(seed) mod 15 + 1`. */
export function defaultAvatarSrc(seed: string) {
  const number = (avatarSeedHash(seed) % DEFAULT_AVATAR_COUNT) + 1;
  return `/avatars/avatar-${String(number).padStart(2, "0")}.svg`;
}

export interface AvatarProps
  extends
    Omit<React.HTMLAttributes<HTMLSpanElement>, "children">,
    VariantProps<typeof avatarVariants> {
  name: string;
  src?: string;
  alt?: string;
  /** Stable key for the generated avatar, usually the user id. Falls back to `name`. */
  seed?: string;
}

export function Avatar({ name, src, alt = "", seed, size, className, ...props }: AvatarProps) {
  const generatedSrc = defaultAvatarSrc(seed ?? name);
  // Explicit picture first, then the generated avatar, then initials once both fail to load.
  const [failedSources, setFailedSources] = React.useState<readonly string[]>([]);
  const imageSrc = [src, generatedSrc].find(
    (candidate) => candidate && !failedSources.includes(candidate),
  );

  return (
    <span className={cn(avatarVariants({ size }), className)} title={name} {...props}>
      {imageSrc ? (
        <Image
          key={imageSrc}
          src={imageSrc}
          // The generated avatar is decorative: the name is always available as sr-only text.
          alt={imageSrc === src ? alt || name : ""}
          fill
          sizes="64px"
          className="object-cover"
          unoptimized
          onError={() =>
            setFailedSources((failed) =>
              failed.includes(imageSrc) ? failed : [...failed, imageSrc],
            )
          }
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}

export interface AvatarStackProps extends React.HTMLAttributes<HTMLDivElement> {
  people: Array<Pick<AvatarProps, "name" | "src" | "alt" | "seed">>;
  max?: number;
  size?: VariantProps<typeof avatarVariants>["size"];
}

export function AvatarStack({
  people,
  max = 4,
  size = "default",
  className,
  ...props
}: AvatarStackProps) {
  const visible = people.slice(0, max);
  const overflow = Math.max(people.length - visible.length, 0);

  return (
    <div
      className={cn("flex items-center -space-x-2", className)}
      aria-label={`${people.length} trip ${people.length === 1 ? "member" : "members"}`}
      {...props}
    >
      {visible.map((person) => (
        <Avatar key={person.seed ?? person.name} {...person} size={size} />
      ))}
      {overflow > 0 ? (
        <span className={cn(avatarVariants({ size }), "bg-surface-muted text-muted-foreground")}>
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
