"use client";

import * as React from "react";
import { Check, Copy, LoaderCircle, QrCode as QrIcon } from "lucide-react";

import type { TransferPayeeDto } from "@/modules/expenses/domain/dto";
import { buildVietQrPayload, toVietQrMemo } from "@/modules/expenses/domain/vietqr";
import { expenseApiErrorText, expenseMessages } from "@/modules/expenses/ui/messages";
import { findVietQrBank } from "@/modules/identity/domain/bank-account";
import { formatMoney } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { encodeQr, QrCode } from "@/shared/ui/qr-code";

type State =
  | { kind: "loading" }
  | { kind: "error"; text: string }
  | { kind: "ready"; payee: TransferPayeeDto };

/** Nút và hộp thoại chuyển khoản VietQR cho một khoản mình đang nợ. */
export function VietQrTransfer({
  tripId,
  fromName,
  toUserId,
  toName,
  amountLabel,
  onPaid,
}: {
  tripId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  /** The row's amount, formatted, for the button's accessible name. */
  amountLabel: string;
  /** Marks the transfer as paid (the row's tick). */
  onPaid: () => void;
}) {
  const locale = useLocale();
  const t = expenseMessages[locale].settle;
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const [copied, setCopied] = React.useState(false);

  /** Tải tài khoản người nhận mỗi lần mở hộp thoại (số tiền có thể đã đổi). */
  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    setCopied(false);
    try {
      // Gọi API GET /api/v1/trips/{tripId}/settlement/payee: tài khoản người mình đang nợ.
      const response = await fetch(
        `/api/v1/trips/${encodeURIComponent(tripId)}/settlement/payee?toUserId=${encodeURIComponent(toUserId)}`,
        { cache: "no-store" },
      );
      const body = (await response.json().catch(() => null)) as
        | (TransferPayeeDto & { error?: undefined })
        | { error?: { code?: string; message?: string } }
        | null;
      if (!response.ok || !body || body.error) {
        const error = body?.error;
        setState({
          kind: "error",
          text: error?.message
            ? expenseApiErrorText(locale, error.code, error.message)
            : t.vietqrFailed,
        });
        return;
      }
      setState({ kind: "ready", payee: body as TransferPayeeDto });
    } catch {
      setState({ kind: "error", text: t.vietqrFailed });
    }
  }, [locale, t.vietqrFailed, toUserId, tripId]);

  /** Mở hoặc đóng hộp thoại; khi mở thì tải lại dữ liệu. */
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void load();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {/* Nút Chuyển khoản VietQR */}
        <Button
          variant="secondary"
          size="sm"
          className="mt-1.5"
          aria-label={t.vietqrLabel(toName, amountLabel)}
        >
          <QrIcon aria-hidden />
          {t.vietqr}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.vietqrTitle(toName)}</DialogTitle>
          <DialogDescription>{t.vietqrDescription}</DialogDescription>
        </DialogHeader>
        {state.kind === "loading" ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            {t.vietqrLoading}
          </p>
        ) : state.kind === "error" ? (
          <p role="alert" className="rounded-control bg-coral-soft p-3 text-sm text-foreground">
            {state.text}
          </p>
        ) : state.payee.bankAccount ? (
          <PayeeDetails
            payee={state.payee}
            bankAccount={state.payee.bankAccount}
            memo={toVietQrMemo(`TripShare ${fromName}`)}
            toName={toName}
            copied={copied}
            onCopy={async (text) => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          />
        ) : (
          <p className="rounded-control bg-surface-muted p-3 text-sm text-foreground">
            {t.vietqrNoAccount(toName)}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            {/* Nút Đóng */}
            <Button variant="secondary">{t.close}</Button>
          </DialogClose>
          {state.kind === "ready" && state.payee.bankAccount ? (
            /* Nút Tôi đã chuyển: đánh dấu khoản này đã trả */
            <Button
              onClick={() => {
                setOpen(false);
                onPaid();
              }}
            >
              <Check aria-hidden />
              {t.iPaid}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mã QR và thông tin tài khoản người nhận. */
function PayeeDetails({
  payee,
  bankAccount,
  memo,
  toName,
  copied,
  onCopy,
}: {
  payee: TransferPayeeDto;
  bankAccount: NonNullable<TransferPayeeDto["bankAccount"]>;
  memo: string;
  toName: string;
  copied: boolean;
  onCopy: (text: string) => void;
}) {
  const locale = useLocale();
  const t = expenseMessages[locale].settle;
  const data = React.useMemo(
    () =>
      encodeQr(
        buildVietQrPayload({
          bankBin: bankAccount.bankBin,
          accountNumber: bankAccount.accountNumber,
          amount: payee.amount,
          memo,
        }),
      ),
    [bankAccount, memo, payee.amount],
  );
  const bank = findVietQrBank(bankAccount.bankBin);
  const rows: Array<[string, React.ReactNode]> = [
    [t.bank, bank?.shortName ?? bankAccount.bankBin],
    [t.accountName, bankAccount.accountName],
    [t.amount, formatMoney(locale, payee.amount, "VND")],
    [t.memo, memo],
  ];
  return (
    <div className="grid justify-items-center gap-4">
      <QrCode data={data} label={t.vietqrImage(toName)} className="size-56" />
      <dl className="grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t.accountNumber}</dt>
        <dd className="flex min-w-0 items-center justify-end gap-2">
          <span className="truncate font-semibold tabular-nums">{bankAccount.accountNumber}</span>
          {/* Nút Sao chép số tài khoản */}
          <Button
            variant="ghost"
            size="sm"
            aria-label={copied ? t.copied : t.copyAccount}
            onClick={() => onCopy(bankAccount.accountNumber)}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </dd>
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-semibold wrap-break-word">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
}
