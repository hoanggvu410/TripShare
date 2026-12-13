import Link from "next/link";
import { ExternalLink, Sparkles } from "lucide-react";

import { tripsMessages } from "@/modules/trips/ui/messages";
import type { Locale } from "@/shared/i18n/locales";
import { Card } from "@/shared/ui/card";

export interface TripAttributionValue {
  publicPlanId: string;
  authorName: string;
  publicLinkAvailable: boolean;
}

export interface TripAttributionProps {
  attribution: TripAttributionValue | null;
  locale?: Locale;
}

/** Dòng ghi công tác giả gốc của chuyến đi sao chép. */
export function TripAttribution({ attribution, locale = "en" }: TripAttributionProps) {
  if (!attribution) return null;
  const t = tripsMessages[locale].attribution;

  return (
    /* Dòng ghi công tác giả gốc */
    <aside className="mt-6" aria-label={t.label}>
      <Card
        padding="sm"
        className="flex flex-col gap-3 border-primary/15 bg-primary-soft sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface text-primary shadow-xs">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t.title}</p>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              {t.author({ name: attribution.authorName })}
            </p>
          </div>
        </div>
        {attribution.publicLinkAvailable ? (
          /* Link xem plan gốc */
          <Link
            href={`/plans/${encodeURIComponent(attribution.publicPlanId)}`}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-control text-sm font-semibold text-primary underline-offset-4 hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:self-auto"
          >
            {t.viewOriginal}
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </Card>
    </aside>
  );
}
