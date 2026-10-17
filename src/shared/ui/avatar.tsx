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

export interface AvatarProps
  extends
    Omit<React.HTMLAttributes<HTMLSpanElement>, "children">,
    VariantProps<typeof avatarVariants> {
  name: string;
  src?: string;
  alt?: string;
}

export function Avatar({ name, src, alt = "", size, className, ...props }: AvatarProps) {
  return (
    <span className={cn(avatarVariants({ size }), className)} title={name} {...props}>
      {src ? (
        <Image src={src} alt={alt || name} fill sizes="64px" className="object-cover" unoptimized />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}

export interface AvatarStackProps extends React.HTMLAttributes<HTMLDivElement> {
  people: Array<Pick<AvatarProps, "name" | "src" | "alt">>;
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
        <Avatar key={person.name} {...person} size={size} />
      ))}
      {overflow > 0 ? (
        <span className={cn(avatarVariants({ size }), "bg-surface-muted text-muted-foreground")}>
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
