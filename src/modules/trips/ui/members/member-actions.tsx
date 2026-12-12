"use client";

import { useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, LogOut, Trash2 } from "lucide-react";

import { InviteQrCode } from "@/modules/trips/ui/members/invite-qr";
import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { formatMoney } from "@/shared/i18n/format";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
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

class RequestError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** Gọi API thành viên. */
async function request(locale: Locale, path: string, method: string) {
  // Gọi API chung cho thao tác thành viên.
  const response = await fetch(path, { method });
  const payload =
    response.status === 204
      ? null
      : ((await response.json()) as {
          inviteUrl?: string;
          error?: { code?: string; message?: string };
        });
  if (!response.ok)
    throw new RequestError(
      tripApiErrorText(locale, payload?.error, tripsMessages[locale].members.requestFailed),
      payload?.error?.code,
    );
  return payload;
}

/** Nút tạo link mời. */
export function InviteLinkButton({ tripId }: { tripId: string }) {
  const locale = useLocale();
  const t = tripsMessages[locale].members;
  const [url, setUrl] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  /** Tạo link mời mới. */
  async function create() {
    setPending(true);
    setError(undefined);
    try {
      // Gọi API POST /api/v1/trips/{tripId}/invites: tạo link mời.
      const data = await request(locale, `/api/v1/trips/${tripId}/invites`, "POST");
      if (!data?.inviteUrl) throw new Error(t.inviteNotReceived);
      setUrl(data.inviteUrl);
      setCopied(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.inviteFailed);
    } finally {
      setPending(false);
    }
  }
  /** Sao chép link mời. */
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError(undefined);
    } catch {
      setError(t.copyFailed);
    }
  }
  return (
    <div className="grid gap-3">
      {/* Nút Tạo link mời */}
      <Button size="lg" onClick={create} disabled={pending} className="w-full">
        <Link2 aria-hidden />
        {pending ? t.creatingLink : t.createLink}
      </Button>
      {url ? (
        <div className="flex gap-2">
          {/* Ô hiển thị link mời */}
          <input
            readOnly
            value={url}
            aria-label={t.linkLabel}
            className="min-h-12 min-w-0 flex-1 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-sm text-secondary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {/* Nút Sao chép link */}
          <Button size="lg" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? t.copied : t.copy}
          </Button>
        </div>
      ) : null}
      {url ? (
        <InviteQrCode url={url} label={t.qrLabel} hint={t.qrHint} downloadLabel={t.downloadQr} />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Plan 37 H-D1: a member's settlement balance. `amount` is absolute; `direction` says who owes. */
export interface MemberBalanceView {
  amount: string;
  currency: string;
  direction: "owes" | "owed";
}

type Router = ReturnType<typeof useRouter>;

/**
 * Shared submit logic of the leave and remove dialogs. A known balance, or a 409
 * OUTSTANDING_BALANCE from the server (the page did not know it), turns the confirm button into
 * the "anyway" variant, which sends `?confirmBalance=1`.
 */
/** Hook xử lý rời hoặc xóa thành viên, có xác nhận số dư. */
function useDeparture(
  path: string,
  method: string,
  balance: MemberBalanceView | undefined,
  fallback: string,
  outstanding: string,
  onDone: (router: Router) => void,
) {
  const router = useRouter();
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [balanceReported, setBalanceReported] = useState(false);
  const confirm = Boolean(balance) || balanceReported;
  /** Gửi yêu cầu rời hoặc xóa. */
  async function submit() {
    setPending(true);
    setError(undefined);
    try {
      // Gọi API POST .../leave (rời) hoặc DELETE .../members/{userId} (xóa thành viên).
      await request(locale, confirm ? `${path}?confirmBalance=1` : path, method);
      onDone(router);
    } catch (caught) {
      const outstandingBalance =
        caught instanceof RequestError && caught.code === "OUTSTANDING_BALANCE";
      // The server text names the amount in English; Vietnamese gets a short sentence instead.
      setError(
        outstandingBalance && locale !== "en"
          ? outstanding
          : caught instanceof Error
            ? caught.message
            : fallback,
      );
      if (outstandingBalance) {
        setBalanceReported(true);
        router.refresh();
      }
      setPending(false);
    }
  }
  return { pending, error, confirm, submit };
}

/** Ids for the dialog description; the balance warning sits outside the header (full width). */
/** Tạo id mô tả cho hộp thoại (trợ năng). */
function useDescribedBy(balance: MemberBalanceView | undefined) {
  const description = useId();
  const warning = useId();
  return { description, warning, describedBy: balance ? `${description} ${warning}` : description };
}

/** Cảnh báo còn số dư chưa quyết toán. */
function BalanceWarning({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className="text-pretty rounded-control bg-coral-soft px-4 py-3 text-sm font-semibold leading-6 text-foreground"
    >
      {children}
    </p>
  );
}

/** Nút xóa thành viên. */
export function RemoveMemberButton({
  tripId,
  userId,
  name,
  balance,
}: {
  tripId: string;
  userId: string;
  name: string;
  balance?: MemberBalanceView;
}) {
  const locale = useLocale();
  const t = useMessages(tripsMessages).members;
  const { pending, error, confirm, submit } = useDeparture(
    `/api/v1/trips/${tripId}/members/${userId}`,
    "DELETE",
    balance,
    t.removeFailed,
    t.removeOutstanding,
    (router) => router.refresh(),
  );
  const ids = useDescribedBy(balance);
  return (
    <>
      {/* Hộp thoại xóa thành viên */}
      <Dialog>
        <DialogTrigger asChild>
          {/* Nút Xóa thành viên */}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t.removeLabel({ name })}
            className="text-stamp"
          >
            <Trash2 aria-hidden />
            <span aria-hidden="true" className="max-sm:hidden">
              {t.remove}
            </span>
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={ids.describedBy}>
          <DialogHeader>
            <DialogTitle>{t.removeTitle({ name })}</DialogTitle>
            <DialogDescription id={ids.description}>{t.removeDescription}</DialogDescription>
          </DialogHeader>
          {balance ? (
            <BalanceWarning id={ids.warning}>
              {t.removeBalance({
                name,
                owes: balance.direction === "owes",
                amount: formatMoney(locale, balance.amount, balance.currency),
              })}
            </BalanceWarning>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              {/* Nút Hủy */}
              <Button variant="secondary" disabled={pending}>
                {t.cancel}
              </Button>
            </DialogClose>
            {/* Nút xác nhận xóa thành viên */}
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending ? t.removing : confirm ? t.removeAnyway : t.removeMember}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Nút rời chuyến đi. */
export function LeaveTripButton({
  tripId,
  balance,
}: {
  tripId: string;
  balance?: MemberBalanceView;
}) {
  const locale = useLocale();
  const t = useMessages(tripsMessages).members;
  const { pending, error, confirm, submit } = useDeparture(
    `/api/v1/trips/${tripId}/leave`,
    "POST",
    balance,
    t.leaveFailed,
    t.leaveOutstanding,
    (router) => {
      router.push("/trips");
      router.refresh();
    },
  );
  const ids = useDescribedBy(balance);
  return (
    <>
      {/* Hộp thoại rời chuyến đi */}
      <Dialog>
        <DialogTrigger asChild>
          {/* Nút Rời chuyến đi */}
          <Button variant="secondary">
            <LogOut aria-hidden />
            {t.leaveTrip}
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={ids.describedBy}>
          <DialogHeader>
            <DialogTitle>{t.leaveTitle}</DialogTitle>
            <DialogDescription id={ids.description}>{t.leaveDescription}</DialogDescription>
          </DialogHeader>
          {balance ? (
            <BalanceWarning id={ids.warning}>
              {t.leaveBalance({
                owes: balance.direction === "owes",
                amount: formatMoney(locale, balance.amount, balance.currency),
              })}
            </BalanceWarning>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              {/* Nút Hủy */}
              <Button variant="secondary" disabled={pending}>
                {t.cancel}
              </Button>
            </DialogClose>
            {/* Nút xác nhận rời chuyến đi */}
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending ? t.leaving : confirm ? t.leaveAnyway : t.leaveTrip}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
