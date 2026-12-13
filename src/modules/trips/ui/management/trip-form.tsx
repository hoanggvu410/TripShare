"use client";

import { cloneElement, isValidElement, useState, type FormEvent, type ReactElement } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { formatCalendarRange } from "@/shared/format/date";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

const CURRENCIES = ["VND", "USD", "EUR", "JPY"] as const;

/** Đếm số ngày của chuyến đi. */
function tripDays(startDate: string, endDate: string): number | null {
  if (!startDate || !endDate) return null;
  const days =
    Math.round(
      (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000,
    ) + 1;
  return Number.isFinite(days) ? days : null;
}

/**
 * Props the form sets on a `destinationInput` element (wave A). The element must render one text
 * input with this `id` and `name`, show `value` and report every change through `onValueChange`.
 */
export interface TripDestinationInputProps {
  id: string;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  required: boolean;
  placeholder: string;
}

const DESTINATION_INPUT_ID = "new-trip-destination";

export interface CreateTripFormProps {
  /** AI-01: shows the "Plan with AI" link; the page passes the server flag. */
  planDraftEnabled?: boolean;
  /**
   * Wave A: replaces the plain destination input, e.g. with the destination suggestions from
   * planning (trips does not import planning). The form adds `TripDestinationInputProps`.
   */
  destinationInput?: ReactElement<Partial<TripDestinationInputProps>>;
}

/** The new-trip form with a live ticket preview (UI-02). Field names match the API. */
/** Form tạo chuyến đi mới. */
export function CreateTripForm({
  planDraftEnabled = false,
  destinationInput,
}: CreateTripFormProps) {
  const router = useRouter();
  const locale = useLocale();
  const t = tripsMessages[locale].form;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currency, setCurrency] = useState("VND");
  const days = tripDays(startDate, endDate);
  const datesWrong = days !== null && days < 1;

  /** Gửi form tạo chuyến đi. */
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (datesWrong) return;
    setPending(true);
    setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      const description = String(form.get("description") ?? "").trim();
      // Gọi API POST /api/v1/trips: tạo chuyến đi.
      const response = await fetch("/api/v1/trips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          destination: form.get("destination"),
          startDate: form.get("startDate"),
          endDate: form.get("endDate"),
          description: description || null,
          currency: form.get("currency"),
        }),
      });
      const payload = (await response.json()) as {
        id?: string;
        error?: { code?: string; message?: string };
      };
      if (!response.ok || !payload.id)
        throw new Error(tripApiErrorText(locale, payload.error, t.createFailed));
      router.push(`/trips/${payload.id}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.createFailed);
      setPending(false);
    }
  }

  const fieldClass = "grid gap-2 text-sm font-semibold";
  const destinationProps: TripDestinationInputProps = {
    id: DESTINATION_INPUT_ID,
    name: "destination",
    value: destination,
    onValueChange: setDestination,
    required: true,
    placeholder: t.destinationPlaceholder,
  };
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
      {/* Form tạo chuyến đi */}
      <form
        className="grid gap-5 rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)] sm:p-8"
        onSubmit={onSubmit}
        aria-labelledby="new-trip-heading"
      >
        <div>
          <h1
            id="new-trip-heading"
            className="font-display text-4xl font-extrabold leading-none tracking-[-0.03em] sm:text-5xl"
          >
            {t.heading}
          </h1>
          <p className="mt-2.5 text-secondary-foreground">{t.intro}</p>
          {planDraftEnabled ? (
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-secondary-foreground">
              {/* Link Lập kế hoạch bằng AI */}
              <Link
                href="/trips/new/draft"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Sparkles aria-hidden="true" />
                {t.planWithAi}
              </Link>
              {t.draftHint}
            </p>
          ) : null}
        </div>
        <label className={fieldClass}>
          {t.name}
          {/* Ô nhập tên chuyến đi */}
          <Input
            name="name"
            required
            placeholder={t.namePlaceholder}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className={fieldClass}>
          <label htmlFor={DESTINATION_INPUT_ID}>{t.destination}</label>
          {isValidElement(destinationInput) ? (
            cloneElement(destinationInput, destinationProps)
          ) : (
            /* Ô nhập điểm đến */
            <Input
              id={destinationProps.id}
              name={destinationProps.name}
              required
              placeholder={destinationProps.placeholder}
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          )}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={fieldClass}>
            {t.startDate}
            {/* Ô chọn ngày đi */}
            <Input
              name="startDate"
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          <label className={fieldClass}>
            {t.endDate}
            {/* Ô chọn ngày về */}
            <Input
              name="endDate"
              type="date"
              required
              value={endDate}
              invalid={datesWrong}
              aria-describedby={datesWrong ? "new-trip-dates-error" : undefined}
              onChange={(event) => setEndDate(event.target.value)}
            />
            {datesWrong ? (
              <span id="new-trip-dates-error" className="text-sm font-semibold text-stamp">
                {t.datesWrong}
              </span>
            ) : null}
          </label>
        </div>
        <label className={fieldClass}>
          <span>
            {t.description} <span className="font-medium text-muted-foreground">{t.optional}</span>
          </span>
          {/* Ô nhập mô tả */}
          <textarea
            name="description"
            rows={4}
            placeholder={t.descriptionPlaceholder}
            className="w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          />
        </label>
        <label className={cn(fieldClass, "sm:max-w-72")}>
          {t.currency}
          {/* Ô chọn loại tiền */}
          <select
            name="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="h-12 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-medium outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code} · {t.currencies[code]}
              </option>
            ))}
          </select>
          <span className="text-[0.8125rem] font-normal text-muted-foreground">
            {t.currencyHint}
          </span>
        </label>
        {error ? (
          <p
            role="alert"
            className="rounded-control border border-coral/40 bg-coral-soft px-3 py-2 text-sm"
          >
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-between">
          {/* Link Hủy */}
          <Link href="/trips" className={buttonVariants({ variant: "ghost" })}>
            {t.cancel}
          </Link>
          {/* Nút Tạo chuyến đi */}
          <Button type="submit" size="lg" disabled={pending || datesWrong}>
            {pending ? t.creating : t.create}
          </Button>
        </div>
      </form>

      {/* Cột xem trước vé chuyến đi */}
      <aside className="order-first lg:sticky lg:top-24 lg:order-none" aria-label={t.preview}>
        <p className="mb-3 text-sm font-semibold text-muted-foreground">{t.yourTicket}</p>
        <div
          className="grid grid-cols-[minmax(0,1fr)_9rem] rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_12.5rem] lg:-rotate-1"
          aria-hidden="true"
        >
          <div className="min-w-0 p-5 sm:p-6">
            <p className="text-[0.8125rem] text-muted-foreground">{t.trip}</p>
            <p className="wrap-break-word font-display text-2xl font-extrabold leading-tight tracking-tight">
              {name.trim() || t.nextTrip}
            </p>
            <p className="mt-3.5 text-[0.8125rem] text-muted-foreground">{t.to}</p>
            <p className="wrap-break-word font-condensed text-[length:clamp(1.75rem,8.5vw,2.75rem)] font-extrabold leading-[0.95]">
              {destination.trim() || t.somewhereNew}
            </p>
            <p className="mt-3.5 text-sm text-secondary-foreground">
              {days !== null && !datesWrong
                ? `${formatCalendarRange(startDate, endDate, locale)} · ${currency}`
                : t.pickDates}
            </p>
          </div>
          <div className="ticket-stub relative grid place-content-center rounded-r-card-lg px-4 pr-10 text-center">
            <span className="absolute -left-3.5 -top-[13px] size-[26px] rounded-full bg-background" />
            <span className="absolute -bottom-[13px] -left-3.5 size-[26px] rounded-full bg-background" />
            <span className="font-condensed text-6xl font-extrabold leading-none">
              {days !== null && !datesWrong ? days : "–"}
            </span>
            <span className="font-condensed text-xl font-extrabold">{t.days(days ?? 0)}</span>
          </div>
        </div>
        <p className="mt-5 max-w-[40ch] text-sm text-muted-foreground">{t.privacy}</p>
      </aside>
    </div>
  );
}
