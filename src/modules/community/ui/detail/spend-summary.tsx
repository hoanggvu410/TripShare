import type { PublicPlanSpendDto } from "@/modules/community/domain/dto";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { formatCompactMoney } from "@/modules/community/ui/spend-label";
import { SpendTierBadge } from "@/modules/community/ui/spend-tier-badge";
import type { Locale } from "@/shared/i18n/locales";

/** The cost block of a public plan: the per-person-per-day figure first, the group total under it. */
/** Khối Chi phí chuyến đi trên trang plan. */
export function SpendSummary({
  spend,
  sample,
  locale,
}: {
  spend: PublicPlanSpendDto;
  /** TripShare sample plans carry made-up estimates and must say so. */
  sample: boolean;
  locale: Locale;
}) {
  const t = detailMessages[locale].spend;
  return (
    /* Khối chi phí chuyến đi */
    <section
      aria-label={t.title}
      className="mt-5 max-w-md rounded-card border border-dashed border-border-strong bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-condensed text-base font-extrabold uppercase tracking-wide text-secondary-foreground">
          {t.title}
        </h2>
        {spend.tier ? <SpendTierBadge tier={spend.tier} locale={locale} /> : null}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="font-display text-3xl font-extrabold tracking-[-0.02em]">
          ~{formatCompactMoney(spend.perPersonPerDay, spend.currency, locale)}
        </span>
        <span className="text-sm font-semibold text-secondary-foreground">{t.perPersonPerDay}</span>
      </p>
      <p className="mt-1 text-sm font-semibold text-secondary-foreground">
        {t.groupTotal(formatCompactMoney(spend.total, spend.currency, locale))}
      </p>
      <p className="mt-2.5 text-[0.8125rem] leading-5 text-muted-foreground">
        {sample ? t.sampleNote : t.recordedNote}
      </p>
    </section>
  );
}
