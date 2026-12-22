import Link from "next/link";
import { Bookmark } from "lucide-react";

import type { SavedPublicPlanDto } from "@/modules/community/server";
import type { Locale } from "@/shared/i18n/locales";
import { defineMessages } from "@/shared/i18n/messages";

const savedPlansMessages = defineMessages(
  {
    heading: "Saved plans",
    note: "Itineraries from Explore you saved to use later. Only you see this list.",
    empty: "Nothing saved yet. Tap “Save” on a plan in Explore.",
    explore: "Browse Explore",
    meta: (destination: string, days: number, author: string) =>
      `${destination} · ${days} ${days === 1 ? "day" : "days"} · by ${author}`,
  },
  {
    heading: "Plan đã lưu",
    note: "Lịch trình trên Khám phá bạn lưu lại để dùng sau. Chỉ bạn thấy danh sách này.",
    empty: "Chưa lưu plan nào. Bấm “Lưu” trên một plan ở Khám phá.",
    explore: "Xem Khám phá",
    meta: (destination, days, author) => `${destination} · ${days} ngày · của ${author}`,
  },
);

/** Plan 41 L12: các plan công khai người dùng đã lưu, trên trang hồ sơ. */
export function SavedPlans({
  plans,
  locale,
  className,
}: {
  plans: SavedPublicPlanDto[];
  locale: Locale;
  className: string;
}) {
  const t = savedPlansMessages[locale];
  return (
    <section className={className} aria-labelledby="saved-plans-heading">
      <h2
        id="saved-plans-heading"
        className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
      >
        <Bookmark aria-hidden="true" className="size-5" />
        {t.heading}
      </h2>
      <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.note}</p>
      {plans.length === 0 ? (
        <p className="text-sm">
          {t.empty} {/* Link sang trang Khám phá */}
          <Link href="/discover" className="font-bold text-primary hover:underline">
            {t.explore}
          </Link>
        </p>
      ) : (
        <ul className="grid gap-2">
          {plans.map((plan) => (
            <li key={plan.id}>
              {/* Link mở plan đã lưu */}
              <Link
                href={`/plans/${encodeURIComponent(plan.id)}`}
                className="block rounded-control bg-surface-muted p-3 outline-none hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block font-bold">{plan.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {t.meta(plan.destination, plan.durationDays, plan.authorName)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
