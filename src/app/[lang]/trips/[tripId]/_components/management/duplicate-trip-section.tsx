"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";

import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import type { DuplicateTripDto } from "@/modules/community/domain/duplicate-trip";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

const headingClass = "font-display text-[1.375rem] font-extrabold tracking-[-0.02em]";

/** Hôm nay theo lịch của trình duyệt, dạng YYYY-MM-DD. */
function todayInBrowser(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Plan 41 L7: khối nhân bản chuyến đi trong hộp thoại Quản lý (chỉ chủ chuyến đi thấy). */
export function DuplicateTripSection({
  id,
  tripId,
  tripName,
}: {
  id?: string;
  tripId: string;
  tripName: string;
}) {
  const router = useRouter();
  const t = useMessages(tripPagesMessages).duplicate;
  const baseId = React.useId();
  const [name, setName] = React.useState(() => t.copyName(tripName).slice(0, 200));
  const [startDate, setStartDate] = React.useState(todayInBrowser);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  /** Gửi yêu cầu nhân bản rồi mở chuyến mới. */
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      // Gọi API POST /api/v1/trips/[tripId]/duplicate: nhân bản chuyến đi.
      const response = await fetch(`/api/v1/trips/${encodeURIComponent(tripId)}/duplicate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim() || undefined, startDate }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const created = (await response.json()) as DuplicateTripDto;
      router.push(`/trips/${created.id}`);
    } catch {
      setError(t.failed);
      setPending(false);
    }
  }

  return (
    <section id={id} aria-labelledby={`${baseId}-heading`} className="min-w-0 scroll-mt-4">
      <h2 id={`${baseId}-heading`} className={headingClass}>
        {t.heading}
      </h2>
      <p className="mt-2 text-sm leading-6 text-secondary-foreground">{t.intro}</p>
      {/* Form nhân bản chuyến đi */}
      <form
        onSubmit={submit}
        className="mt-3.5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          {t.name}
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          {t.startDate}
          <Input
            type="date"
            required
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>
        {/* Nút Nhân bản */}
        <Button type="submit" variant="secondary" disabled={pending || !startDate}>
          <Copy aria-hidden="true" />
          {pending ? t.pending : t.submit}
        </Button>
      </form>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-stamp">
          {error}
        </p>
      ) : null}
    </section>
  );
}
