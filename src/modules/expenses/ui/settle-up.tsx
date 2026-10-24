"use client";

import * as React from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import type { SettlementDto, SettlementPaymentDto } from "@/modules/expenses/domain/dto";
import { LocalTime } from "@/shared/format/local-time";
import { plural } from "@/shared/format/plural";
import { formatMoney } from "@/shared/money/format-money";
import { cn } from "@/shared/utils";

export interface SettleUpProps {
  tripId: string;
  currentUserId: string;
  currency: string;
  names: Record<string, string>;
  settlement: SettlementDto;
  /** Reloads expenses and settlement; resolves once the new data is shown. */
  onChanged: () => Promise<void> | void;
}

type Transfer = SettlementDto["transfers"][number];
type Notice = { kind: "status" | "alert"; scope: "transfers" | "paid"; text: string };

const SETTLEMENT_CHANGED_MESSAGE = "Balances changed. Please check the transfers again.";
const PAYMENT_GONE_MESSAGE = "This payment was already removed.";

function transferKey(transfer: Transfer): string {
  return `${transfer.fromUserId}>${transfer.toUserId}>${transfer.amount}`;
}

async function readApiError(response: Response): Promise<{ code?: string; message: string }> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return {
    code: body?.error?.code,
    message: body?.error?.message ?? `Could not complete the request (${response.status}).`,
  };
}

export function SettleUp({
  tripId,
  currentUserId,
  currency,
  names,
  settlement,
  onChanged,
}: SettleUpProps) {
  const [pendingTicks, setPendingTicks] = React.useState<ReadonlySet<string>>(() => new Set());
  const [pendingUndos, setPendingUndos] = React.useState<ReadonlySet<string>>(() => new Set());
  const [notice, setNotice] = React.useState<Notice | null>(null);
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}/settlement/payments`;
  const nameOf = (userId: string) => names[userId] ?? "Former member";
  const isParty = (item: { fromUserId: string; toUserId: string }) =>
    item.fromUserId === currentUserId || item.toUserId === currentUserId;
  const { transfers, payments, reduction } = settlement;
  const idPrefix = React.useId();
  const simplified = reduction.directCount > reduction.simplifiedCount;

  const withKey = (set: ReadonlySet<string>, key: string, present: boolean) => {
    const next = new Set(set);
    if (present) next.add(key);
    else next.delete(key);
    return next;
  };

  const tick = async (transfer: Transfer) => {
    const key = transferKey(transfer);
    if (!isParty(transfer) || pendingTicks.has(key)) return;
    setNotice(null);
    // Optimistic: the row reads as paid while the request runs and reverts if it fails.
    setPendingTicks((current) => withKey(current, key, true));
    try {
      const response = await fetch(base, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fromUserId: transfer.fromUserId,
          toUserId: transfer.toUserId,
          amount: transfer.amount,
        }),
      });
      if (response.ok) {
        await onChanged();
      } else {
        const error = await readApiError(response);
        if (response.status === 409 && error.code === "SETTLEMENT_CHANGED") {
          await onChanged();
          setNotice({ kind: "status", scope: "transfers", text: SETTLEMENT_CHANGED_MESSAGE });
        } else {
          setNotice({ kind: "alert", scope: "transfers", text: error.message });
        }
      }
    } catch {
      setNotice({
        kind: "alert",
        scope: "transfers",
        text: "Could not mark the transfer as paid. Try again.",
      });
    } finally {
      setPendingTicks((current) => withKey(current, key, false));
    }
  };

  const undo = async (payment: SettlementPaymentDto) => {
    if (!isParty(payment) || pendingUndos.has(payment.id)) return;
    setNotice(null);
    setPendingUndos((current) => withKey(current, payment.id, true));
    try {
      const response = await fetch(`${base}/${encodeURIComponent(payment.id)}`, {
        method: "DELETE",
      });
      if (response.ok) {
        await onChanged();
      } else {
        const error = await readApiError(response);
        if (response.status === 404 && error.code === "SETTLEMENT_PAYMENT_NOT_FOUND") {
          await onChanged();
          setNotice({ kind: "status", scope: "paid", text: PAYMENT_GONE_MESSAGE });
        } else {
          setNotice({ kind: "alert", scope: "paid", text: error.message });
        }
      }
    } catch {
      setNotice({ kind: "alert", scope: "paid", text: "Could not undo the payment. Try again." });
    } finally {
      setPendingUndos((current) => withKey(current, payment.id, false));
    }
  };

  // The status region stays mounted so screen readers announce changes; alerts appear in the
  // card where the action happened (the Paid card can disappear after a refresh).
  const status = notice?.kind === "status" ? notice.text : "";
  const alertIn = (scope: Notice["scope"]) =>
    notice?.kind === "alert" &&
    (notice.scope === scope || (scope === "transfers" && payments.length === 0)) ? (
      <p
        role="alert"
        className="mx-5 mb-3 rounded-control border border-coral bg-coral-soft p-3 text-sm text-foreground"
      >
        {notice.text}
      </p>
    ) : null;

  return (
    <>
      {/* The settle-up receipt (UI-02 motif): paper with a torn edge and a stamp. */}
      <Card padding="none" className="relative mb-3 rounded-b-none border-0 shadow-card">
        <section aria-labelledby="suggested-transfers-heading">
          {/* The stamp sits beside the heading, never over the transfer rows. */}
          <div className="flex items-start justify-between gap-4 p-5 pb-3 sm:p-6 sm:pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h3
                  id="suggested-transfers-heading"
                  className="font-display text-[1.75rem] font-extrabold tracking-[-0.02em]"
                >
                  Suggested transfers
                </h3>
                <Badge variant="yellow">{transfers.length}</Badge>
              </div>
              {simplified ? (
                <p className="mt-1.5 text-sm font-semibold text-foreground">
                  Simplified from {plural(reduction.directCount, "direct debt")} to{" "}
                  {plural(reduction.simplifiedCount, "transfer")}
                </p>
              ) : (
                <p className="mt-1.5 text-sm text-muted-foreground">Tick a transfer once paid.</p>
              )}
            </div>
            {simplified ? (
              <span
                aria-hidden="true"
                className="grid size-[5.5rem] shrink-0 -rotate-12 place-items-center rounded-full border-4 border-stamp p-2.5 text-center font-condensed text-sm font-extrabold leading-tight text-stamp motion-safe:animate-[stamp_.5s_.15s_both] sm:size-24 sm:text-base"
              >
                {reduction.simplifiedCount} transfers, not {reduction.directCount}
              </span>
            ) : null}
          </div>
          <p
            role="status"
            className={
              status
                ? "mx-5 mb-3 rounded-control border border-border bg-surface-muted p-3 text-sm text-foreground"
                : "sr-only"
            }
          >
            {status}
          </p>
          {alertIn("transfers")}
          <ul className="mx-5 divide-y-2 divide-dashed divide-border border-y-2 border-dashed border-border">
            {transfers.map((transfer, index) => {
              const key = transferKey(transfer);
              const from = nameOf(transfer.fromUserId);
              const to = nameOf(transfer.toUserId);
              const amount = formatMoney(transfer.amount, currency);
              const allowed = isParty(transfer);
              const pending = pendingTicks.has(key);
              const hintId = `${idPrefix}-transfer-hint-${index}`;
              return (
                <li
                  key={`${transfer.fromUserId}-${transfer.toUserId}-${index}`}
                  aria-busy={pending || undefined}
                  className="flex items-center gap-3 py-3"
                >
                  <label
                    className={cn(
                      "-m-1.5 flex size-11 shrink-0 items-center justify-center",
                      allowed && !pending ? "cursor-pointer" : "cursor-not-allowed",
                    )}
                    title={allowed ? undefined : `Only ${from} or ${to} can mark this`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Mark ${from} pays ${to} ${amount} as paid`}
                      aria-describedby={allowed ? undefined : hintId}
                      checked={pending}
                      disabled={!allowed || pending}
                      onChange={() => void tick(transfer)}
                      className="size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed"
                    />
                  </label>
                  <Avatar name={from} seed={transfer.fromUserId} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold break-words">
                      {from}{" "}
                      <ArrowRight
                        className="inline size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="sr-only">pays</span> {to}
                    </p>
                    {allowed ? null : (
                      <p id={hintId} className="mt-0.5 text-xs text-muted-foreground">
                        Only {from} or {to} can mark this
                      </p>
                    )}
                  </div>
                  <p className="flex items-center gap-1.5 font-condensed text-xl font-extrabold tabular-nums">
                    {pending ? (
                      <LoaderCircle
                        className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                    ) : null}
                    {amount}
                  </p>
                </li>
              );
            })}
            {transfers.length === 0 ? (
              <li className="p-3 text-sm text-muted-foreground">
                {payments.length > 0 ? "All paid up" : "All settled"}
              </li>
            ) : null}
          </ul>
          {transfers.length > 0 ? (
            <p className="px-5 pb-6 pt-3 text-xs leading-5 text-muted-foreground">
              Tick a transfer once paid.
            </p>
          ) : (
            <div className="pb-6" />
          )}
        </section>
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-3 h-3 w-full fill-surface"
          viewBox="0 0 240 12"
          preserveAspectRatio="none"
        >
          <path d="M0 0H240L234 12 228 0 222 12 216 0 210 12 204 0 198 12 192 0 186 12 180 0 174 12 168 0 162 12 156 0 150 12 144 0 138 12 132 0 126 12 120 0 114 12 108 0 102 12 96 0 90 12 84 0 78 12 72 0 66 12 60 0 54 12 48 0 42 12 36 0 30 12 24 0 18 12 12 0 6 12 0 0Z" />
        </svg>
      </Card>
      {payments.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <section aria-labelledby="paid-transfers-heading">
            <div className="flex items-center justify-between p-5 pb-3">
              <h3
                id="paid-transfers-heading"
                className="font-display text-2xl font-extrabold tracking-tight"
              >
                Paid
              </h3>
              <span className="text-sm text-muted-foreground">
                {plural(payments.length, "payment")}
              </span>
            </div>
            {alertIn("paid")}
            <ul className="divide-y divide-border">
              {payments.map((payment) => {
                const from = nameOf(payment.fromUserId);
                const to = nameOf(payment.toUserId);
                const amount = formatMoney(payment.amount, currency);
                const pending = pendingUndos.has(payment.id);
                return (
                  <li
                    key={payment.id}
                    aria-busy={pending || undefined}
                    className="flex items-center gap-3 px-5 py-3"
                  >
                    <Avatar name={from} seed={payment.fromUserId} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words">
                        {from} paid {to}
                        <span className="text-muted-foreground" aria-hidden="true">
                          {" "}
                          ·{" "}
                        </span>
                        <span className="sr-only">, </span>
                        <span className="tabular-nums">{amount}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Marked by {nameOf(payment.createdBy)} ·{" "}
                        <LocalTime value={payment.createdAt} format="datetime" />
                      </p>
                    </div>
                    {isParty(payment) ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        aria-label={`Undo ${from} paid ${to} ${amount}`}
                        onClick={() => void undo(payment)}
                      >
                        {pending ? (
                          <LoaderCircle
                            className="animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : null}
                        Undo
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        </Card>
      ) : null}
    </>
  );
}
