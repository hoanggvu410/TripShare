"use client";

import { Copy, Eye } from "lucide-react";

import type { PublicPlanEngagementDto } from "@/modules/community/domain/dto";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { COUNT_NOUNS } from "@/modules/community/ui/messages";
import { formatCompactCount } from "@/modules/community/ui/spend-label";
import { formatCount } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";

/** Một số liệu tương tác kèm biểu tượng. */
function Stat({
  icon,
  count,
  noun,
}: {
  icon: React.ReactNode;
  count: number;
  noun: "view" | "clone";
}) {
  const locale = useLocale();
  const nouns = COUNT_NOUNS[noun];
  return (
    <li className="inline-flex items-center gap-1.5">
      {icon}
      {/* The exact number for assistive technology; the visible one is compact (1.2K). */}
      <span className="sr-only">{formatCount(locale, count, nouns)}</span>
      <span aria-hidden="true">
        {formatCompactCount(count, locale)}{" "}
        {locale === "vi" ? nouns.vi : nouns.en[count === 1 ? 0 : 1]}
      </span>
    </li>
  );
}

/** Views and clones; likes sit on the Like button and comments under their own heading. */
/** Dãy số lượt xem và lượt dùng. */
export function EngagementStats({ engagement }: { engagement: PublicPlanEngagementDto }) {
  const t = engagementMessages[useLocale()];
  return (
    <ul
      aria-label={t.stats}
      className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground"
    >
      <Stat
        icon={<Eye aria-hidden="true" className="size-4" />}
        count={engagement.viewCount}
        noun="view"
      />
      <Stat
        icon={<Copy aria-hidden="true" className="size-4" />}
        count={engagement.cloneCount}
        noun="clone"
      />
    </ul>
  );
}
