import Link from "next/link";

import { BrandMark } from "@/shared/layout/brand-mark";
import { BrandWordmark } from "@/shared/layout/brand-wordmark";
import { layoutMessages } from "@/shared/layout/messages";
import type { Locale } from "@/shared/i18n/locales";
import { cn } from "@/shared/utils";

interface BrandProps {
  href?: string;
  compact?: boolean;
  className?: string;
  /** Server-safe (no context): pass the page's locale; English by default. */
  locale?: Locale;
}

/** Logo kèm link về trang chính. */
export function Brand({ href = "/trips", compact = false, className, locale = "en" }: BrandProps) {
  const t = layoutMessages[locale];
  return (
    /* Logo dẫn về trang chính */
    <Link
      href={href}
      aria-label={href === "/trips" ? t.brandTrips : t.brandHome}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <BrandMark />
      {!compact && <BrandWordmark />}
    </Link>
  );
}
