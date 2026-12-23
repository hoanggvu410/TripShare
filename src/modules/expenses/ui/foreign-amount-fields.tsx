"use client";

import * as React from "react";

import {
  FOREIGN_CURRENCIES,
  convertForeignAmount,
  defaultForeignCurrency,
  type ExchangeRateDto,
} from "@/modules/expenses/domain/foreign-amount";
import { expenseMessages } from "@/modules/expenses/ui/messages";
import { formatMoney } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/locales";
import { INTL_LOCALE } from "@/shared/i18n/locales";
import { currencyFractionDigits } from "@/shared/money/format-money";
import { Input } from "@/shared/ui/input";

/** Plan 41 L17: the "paid in another currency" part of the expense form. */
export interface ForeignDraft {
  currency: string;
  amount: string;
  rate: string;
  /** loading: fetching today's rate; provider: filled from the API; manual: typed or saved. */
  rateState: "loading" | "provider" | "manual" | "unavailable";
  updatedAt?: string | null;
}

/** Bản nháp ngoại tệ mới với loại tiền mặc định, đang chờ lấy tỷ giá. */
export function newForeignDraft(
  tripCurrency: string,
  currency?: string,
  amount = "",
): ForeignDraft {
  return {
    currency: currency ?? defaultForeignCurrency(tripCurrency),
    amount,
    rate: "",
    rateState: "loading",
  };
}

/** Số tiền theo tiền chuyến tính từ bản nháp ngoại tệ; chuỗi rỗng khi chưa đủ dữ liệu. */
export function foreignConvertedAmount(foreign: ForeignDraft, tripCurrency: string): string {
  return (
    convertForeignAmount(
      foreign.amount.trim(),
      foreign.rate.trim(),
      currencyFractionDigits(tripCurrency),
    ) ?? ""
  );
}

export interface ForeignAmountFieldsProps {
  tripId: string;
  tripCurrency: string;
  locale: Locale;
  value: ForeignDraft | null;
  onChange: React.Dispatch<React.SetStateAction<ForeignDraft | null>>;
  disabled?: boolean;
}

const selectClass =
  "h-12 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft";

/** Ô bật "trả bằng ngoại tệ" cùng loại tiền, số tiền đã trả và tỷ giá (tự lấy, sửa được). */
export function ForeignAmountFields({
  tripId,
  tripCurrency,
  locale,
  value,
  onChange,
  disabled = false,
}: ForeignAmountFieldsProps) {
  const f = expenseMessages[locale].form;
  const currencyId = React.useId();
  const loadingCurrency = value?.rateState === "loading" ? value.currency : null;

  // Lấy tỷ giá hôm nay mỗi khi chọn loại tiền mới (bỏ kết quả cũ nếu người dùng đổi tiếp).
  React.useEffect(() => {
    if (!loadingCurrency) return;
    const controller = new AbortController();
    /** Gọi API lấy tỷ giá và điền vào bản nháp. */
    const load = async () => {
      try {
        // Gọi API GET /api/v1/trips/{tripId}/exchange-rate?from=: lấy tỷ giá sang tiền chuyến.
        const response = await fetch(
          `/api/v1/trips/${encodeURIComponent(tripId)}/exchange-rate?from=${loadingCurrency}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error(String(response.status));
        const rate = (await response.json()) as ExchangeRateDto;
        onChange((current) =>
          current && current.currency === loadingCurrency && current.rateState === "loading"
            ? { ...current, rate: rate.rate, rateState: "provider", updatedAt: rate.updatedAt }
            : current,
        );
      } catch {
        if (controller.signal.aborted) return;
        onChange((current) =>
          current && current.currency === loadingCurrency && current.rateState === "loading"
            ? { ...current, rateState: "unavailable" }
            : current,
        );
      }
    };
    void load();
    return () => controller.abort();
  }, [loadingCurrency, tripId, onChange]);

  const options = FOREIGN_CURRENCIES.filter((code) => code !== tripCurrency) as string[];
  if (value && !options.includes(value.currency)) options.unshift(value.currency);
  const converted = value ? foreignConvertedAmount(value, tripCurrency) : "";
  const updated =
    value?.rateState === "provider" && value.updatedAt
      ? new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium" }).format(
          new Date(value.updatedAt),
        )
      : null;

  return (
    <div className="grid gap-3 rounded-[0.75rem] bg-surface-muted/60 p-3">
      <label className="flex items-center gap-3 text-[0.9375rem] font-bold">
        {/* Ô bật trả bằng ngoại tệ */}
        <input
          type="checkbox"
          checked={value !== null}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.checked ? newForeignDraft(tripCurrency) : null)
          }
          className="size-5 accent-primary"
        />
        {f.foreignToggle}
      </label>
      {value ? (
        <>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid gap-1.5 text-sm font-semibold">
              <label htmlFor={currencyId}>{f.foreignCurrency}</label>
              {/* Ô chọn loại tiền đã trả */}
              <select
                id={currencyId}
                className={selectClass}
                value={value.currency}
                disabled={disabled}
                onChange={(event) =>
                  onChange({
                    ...value,
                    currency: event.target.value,
                    rate: "",
                    rateState: "loading",
                  })
                }
              >
                {options.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <label className="grid gap-1.5 text-sm font-semibold">
              {f.foreignAmount(value.currency)}
              {/* Ô nhập số tiền đã trả bằng ngoại tệ */}
              <Input
                required
                inputMode="decimal"
                className="h-12"
                value={value.amount}
                disabled={disabled}
                onChange={(event) => onChange({ ...value, amount: event.target.value })}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              {f.rate(value.currency, tripCurrency)}
              {/* Ô nhập tỷ giá */}
              <Input
                required
                inputMode="decimal"
                className="h-12"
                value={value.rate}
                disabled={disabled}
                placeholder={value.rateState === "loading" ? "…" : undefined}
                onChange={(event) =>
                  onChange({ ...value, rate: event.target.value, rateState: "manual" })
                }
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {value.rateState === "loading" ? (
              f.rateLoading
            ) : value.rateState === "unavailable" ? (
              f.rateUnavailable
            ) : value.rateState === "provider" ? (
              <>
                <a
                  href="https://www.exchangerate-api.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary underline-offset-2 hover:underline"
                >
                  {f.rateSource}
                </a>
                {updated ? `, ${f.rateUpdated(updated)}` : null}
              </>
            ) : null}
          </p>
          <p className="text-sm font-bold" aria-live="polite">
            {converted
              ? f.converted(formatMoney(locale, converted, tripCurrency))
              : f.convertedInvalid}
          </p>
        </>
      ) : null}
    </div>
  );
}
