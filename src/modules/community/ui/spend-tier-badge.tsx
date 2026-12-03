import type { PublicPlanSpendTier } from "@/modules/community/domain/dto";
import { spendTierLabel } from "@/modules/community/ui/spend-label";
import type { Locale } from "@/shared/i18n/locales";
import { cn } from "@/shared/utils";

/** The spend tier as a small ticket tag. */
/** Nhãn mức chi tiêu trên thẻ plan. */
export function SpendTierBadge({
  tier,
  locale = "en",
  className,
}: {
  tier: PublicPlanSpendTier;
  locale?: Locale;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border border-dashed border-border-strong bg-surface-muted px-2.5 py-1 text-[0.8125rem] font-bold leading-none text-foreground",
        className,
      )}
    >
      {spendTierLabel(tier, locale)}
    </span>
  );
}
