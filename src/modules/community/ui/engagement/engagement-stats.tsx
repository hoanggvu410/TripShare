import { Copy, Eye } from "lucide-react";

import type { PublicPlanEngagementDto } from "@/modules/community/domain/dto";
import { formatEngagementCount } from "@/modules/community/domain/engagement";
import { plural } from "@/shared/format/plural";

function Stat({
  icon,
  count,
  noun,
}: {
  icon: React.ReactNode;
  count: number;
  noun: "view" | "clone";
}) {
  return (
    <li className="inline-flex items-center gap-1.5">
      {icon}
      {/* The exact number for assistive technology; the visible one is compact (1.2K). */}
      <span className="sr-only">{plural(count, noun)}</span>
      <span aria-hidden="true">
        {formatEngagementCount(count)} {count === 1 ? noun : `${noun}s`}
      </span>
    </li>
  );
}

/** Views and clones; likes sit on the Like button and comments under their own heading. */
export function EngagementStats({ engagement }: { engagement: PublicPlanEngagementDto }) {
  return (
    <ul
      aria-label="Itinerary stats"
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
