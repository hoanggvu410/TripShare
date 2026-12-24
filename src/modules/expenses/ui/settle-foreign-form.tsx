"use client";

import * as React from "react";

import {
  FOREIGN_CURRENCIES,
  defaultForeignCurrency,
  displayRate,
  foreignAmountFits,
  foreignAmountFor,
  foreignCurrencyDigits,
  type ExchangeRateDto,
  type PaidIn,
} from "@/modules/expenses/domain/foreign-amount";
import { expenseMessages } from "@/modules/expenses/ui/messages";
import type { Locale } from "@/shared/i18n/locales";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

// A suggested transfer paid in another currency (follow-up to plan 41 L17). The transfer still
// counts as paid in full in the trip currency; the form only records what was handed over.

export interface SettleForeignFormProps {
  tripId: string;
  tripCurrency: string;
  /** The suggested transfer, in the trip currency (decimal string). */
  transferAmount: string;
  /** The transfer formatted for people, e.g. "1,000,000 ₫". */
  transferLabel: string;
  locale: Locale;
  busy: boolean;
  onSubmit: (original: PaidIn) => void;
  onCancel: () => void;
}

type RateState = { currency: string; status: "loading" | "ready" | "unavailable"; rate?: string };

const selectClass =
  "h-11 rounded-[0.75rem] border border-border-strong bg-surface px-3 text-[0.9375rem] font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft";

/** Số chữ số thập phân dùng cho số tiền đã trả (tối đa 4, như cột lưu trong database). */
function amountDigits(currency: string): number {
  return Math.min(foreignCurrencyDigits(currency) ?? 2, 4);
}

/** Form nhỏ ghi lại một khoản chuyển đã trả bằng ngoại tệ, gợi ý số tiền theo tỷ giá hôm nay. */
export function SettleForeignForm({
  tripId,
  tripCurrency,
  transferAmount,
  transferLabel,
  locale,
  busy,
  onSubmit,
  onCancel,
}: SettleForeignFormProps) {
  const t = expenseMessages[locale].settle;
  const [currency, setCurrency] = React.useState(() => defaultForeignCurrency(tripCurrency));
  const [amount, setAmount] = React.useState("");
  // Once the person types an amount, a late rate no longer overwrites it.
  const edited = React.useRef(false);
  const [rate, setRate] = React.useState<RateState>({ currency, status: "loading" });
  const [invalid, setInvalid] = React.useState(false);
  const currencyId = React.useId();
  const amountId = React.useId();
  const hintId = React.useId();

  // Lấy tỷ giá mỗi khi đổi loại tiền để gợi ý số ngoại tệ tương ứng với khoản chuyển.
  React.useEffect(() => {
    const controller = new AbortController();
    /** Gọi API lấy tỷ giá rồi gợi ý số tiền nếu người dùng chưa tự nhập. */
    const load = async () => {
      try {
        // Gọi API GET /api/v1/trips/{tripId}/exchange-rate?from=: tỷ giá sang tiền chuyến.
        const response = await fetch(
          `/api/v1/trips/${encodeURIComponent(tripId)}/exchange-rate?from=${currency}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as ExchangeRateDto;
        setRate({ currency, status: "ready", rate: body.rate });
        const suggested = foreignAmountFor(transferAmount, body.rate, amountDigits(currency));
        if (suggested && !edited.current) setAmount(suggested);
      } catch {
        if (!controller.signal.aborted) setRate({ currency, status: "unavailable" });
      }
    };
    void load();
    return () => controller.abort();
  }, [currency, tripId, transferAmount]);

  const options = FOREIGN_CURRENCIES.filter((code) => code !== tripCurrency) as string[];
  const current = rate.currency === currency ? rate : { currency, status: "loading" as const };

  /** Gửi số tiền đã trả nếu hợp lệ. */
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = amount.trim();
    if (!foreignAmountFits(value, currency)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSubmit({ amount: value, currency });
  };

  return (
    /* Form ghi lại khoản chuyển đã trả bằng ngoại tệ */
    <form
      onSubmit={submit}
      aria-label={t.foreignTitle(transferLabel)}
      className="mt-2 grid gap-3 rounded-[0.75rem] bg-surface-muted/70 p-3"
    >
      <div className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-3">
        <div className="grid gap-1.5 text-sm font-semibold">
          <label htmlFor={currencyId}>{t.foreignCurrency}</label>
          {/* Ô chọn loại tiền đã trả */}
          <select
            id={currencyId}
            className={selectClass}
            value={currency}
            disabled={busy}
            onChange={(event) => {
              setCurrency(event.target.value);
              edited.current = false;
              setAmount("");
              setInvalid(false);
            }}
          >
            {options.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5 text-sm font-semibold">
          <label htmlFor={amountId}>{t.foreignAmount(currency)}</label>
          {/* Ô nhập số tiền đã trả bằng ngoại tệ */}
          <Input
            id={amountId}
            required
            inputMode="decimal"
            className="h-11"
            value={amount}
            disabled={busy}
            aria-invalid={invalid || undefined}
            aria-describedby={hintId}
            placeholder={current.status === "loading" ? "…" : undefined}
            onChange={(event) => {
              setAmount(event.target.value);
              edited.current = true;
              setInvalid(false);
            }}
          />
        </div>
      </div>
      <div id={hintId} className="grid gap-1 text-xs text-muted-foreground" aria-live="polite">
        {invalid ? (
          <p className="font-semibold text-foreground" role="alert">
            {t.foreignInvalid}
          </p>
        ) : null}
        <p>
          {current.status === "loading"
            ? t.foreignRateLoading
            : current.status === "unavailable"
              ? t.foreignRateUnavailable
              : t.foreignSuggested(
                  `1 ${currency} = ${displayRate(current.rate ?? "")} ${tripCurrency}`,
                )}
          {current.status === "ready" ? (
            <>
              {" "}
              <a
                href="https://www.exchangerate-api.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                {expenseMessages[locale].form.rateSource}
              </a>
            </>
          ) : null}
        </p>
        <p>{t.foreignNote(transferLabel)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* Nút đánh dấu đã trả bằng ngoại tệ */}
        <Button type="submit" size="sm" disabled={busy}>
          {t.foreignSubmit}
        </Button>
        {/* Nút hủy trả bằng ngoại tệ */}
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          {t.foreignCancel}
        </Button>
      </div>
    </form>
  );
}
