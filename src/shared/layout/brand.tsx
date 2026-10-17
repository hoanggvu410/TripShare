import Image from "next/image";
import Link from "next/link";

import { cn } from "@/shared/utils";

interface BrandProps {
  href?: string;
  compact?: boolean;
  className?: string;
}

export function Brand({ href = "/trips", compact = false, className }: BrandProps) {
  return (
    <Link
      href={href}
      aria-label={href === "/trips" ? "TripShare — My Trips" : "TripShare home"}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <Image src="/brand/tripshare-logo.svg" alt="" width={39} height={35} aria-hidden />
      {!compact && (
        <Image src="/brand/tripshare-wordmark.svg" alt="" width={122} height={36} aria-hidden />
      )}
    </Link>
  );
}
