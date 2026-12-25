"use client";

import * as React from "react";
import { History } from "lucide-react";

import type { ActivityDto, ActivityPage } from "@/modules/trips/domain/activity";
import { describeActivity } from "@/modules/trips/ui/activity/activity-text";
import { tripsMessages } from "@/modules/trips/ui/messages";
import { LocalTime } from "@/shared/format/local-time";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";
/** Lines shown before "Show older"; the server sends a page of 20. */
const FIRST_VISIBLE = 6;

export interface TripActivityProps {
  tripId: string;
  initialPage: ActivityPage;
}

/** Plan 41 L6: nhật ký hoạt động của chuyến đi trên trang Tổng quan. */
export function TripActivity({ tripId, initialPage }: TripActivityProps) {
  const locale = useLocale();
  const t = tripsMessages[locale].activity;
  const [items, setItems] = React.useState<ActivityDto[]>(initialPage.items);
  const [cursor, setCursor] = React.useState(initialPage.nextCursor);
  const [people, setPeople] = React.useState(initialPage.people);
  const [visible, setVisible] = React.useState(FIRST_VISIBLE);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(false);
  const headingId = React.useId();

  /** Hiện thêm dòng cũ hơn; hết dòng đã tải thì gọi trang kế tiếp. */
  async function showOlder() {
    if (visible < items.length) {
      setVisible((count) => count + 20);
      return;
    }
    if (!cursor) return;
    setLoading(true);
    setError(false);
    try {
      // Gọi API GET /api/v1/trips/[tripId]/activity?cursor=: lấy trang nhật ký cũ hơn.
      const response = await fetch(
        `/api/v1/trips/${encodeURIComponent(tripId)}/activity?cursor=${encodeURIComponent(cursor)}`,
      );
      if (!response.ok) throw new Error(String(response.status));
      const page = (await response.json()) as ActivityPage;
      setItems((current) => [...current, ...page.items]);
      setCursor(page.nextCursor);
      setPeople((current) => ({ ...current, ...page.people }));
      setVisible((count) => count + page.items.length);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const shown = items.slice(0, visible);
  const hasMore = visible < items.length || cursor !== null;

  return (
    <section className={`${panel} mt-6`} aria-labelledby={headingId}>
      <h2
        id={headingId}
        className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
      >
        <History aria-hidden="true" className="size-6" />
        {t.heading}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ol className="mt-4 grid gap-3">
          {shown.map((item) => (
            <li key={item.id} className="flex items-start gap-3">
              <Avatar
                name={item.actorName || t.someone}
                src={item.actorImage ?? undefined}
                seed={item.actorId ?? item.id}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-sm">{describeActivity(item, people, t, locale)}</p>
                {/* LocalTime: the server renders UTC, so the viewer's zone must come after hydration. */}
                <LocalTime
                  value={item.createdAt}
                  format="datetime"
                  className="text-xs text-muted-foreground"
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold">
          {t.failed}
        </p>
      ) : null}
      {hasMore ? (
        /* Nút xem các hoạt động cũ hơn */
        <Button
          variant="ghost"
          size="sm"
          className="mt-3"
          disabled={loading}
          onClick={() => void showOlder()}
        >
          {loading ? t.loading : t.more}
        </Button>
      ) : null}
    </section>
  );
}
