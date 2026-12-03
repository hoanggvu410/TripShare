import type { PublicPlanSpendDto } from "@/modules/community/domain/dto";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { formatCompactMoney } from "@/modules/community/ui/spend-label";
import { SpendTierBadge } from "@/modules/community/ui/spend-tier-badge";
import type { Locale } from "@/shared/i18n/locales";

/** Rút gọn số tiền: tiếng Việt với VND ghi 900k, 1,4tr; còn lại dùng định dạng tiền rút gọn. */
function shortAmount(amount: string, currency: string, locale: Locale): string {
  const value = Number(amount);
  if (locale !== "vi" || currency !== "VND" || !Number.isFinite(value)) {
    return formatCompactMoney(amount, currency, locale);
  }
  if (Math.round(value / 1000) < 1000) return `${Math.round(value / 1000)}k`;
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value / 1e6)}tr`;
}

/** The cost line of a public plan: the tier tag and the price per person per day. */
/** Dòng chi phí trên trang plan: tag mức chi và giá mỗi người mỗi ngày. */
export function SpendSummary({ spend, locale }: { spend: PublicPlanSpendDto; locale: Locale }) {
  const t = detailMessages[locale].spend;
  return (
    /* Khối chi phí chuyến đi */
    <section aria-label={t.title} className="mt-5 flex flex-wrap items-center gap-3">
      {spend.tier ? <SpendTierBadge tier={spend.tier} locale={locale} /> : null}
      <p className="font-display text-2xl font-extrabold tracking-[-0.02em]">
        {t.price(shortAmount(spend.perPersonPerDay, spend.currency, locale))}
      </p>
    </section>
  );
}
