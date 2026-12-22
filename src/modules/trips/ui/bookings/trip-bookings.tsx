"use client";

import * as React from "react";
import {
  BedDouble,
  Bus,
  Car,
  Copy,
  ExternalLink,
  Pencil,
  Plane,
  Plus,
  Ticket,
  TicketsPlane,
  TrainFront,
  Trash2,
  type LucideIcon,
} from "lucide-react";

import {
  BOOKING_ADDRESS_MAX,
  BOOKING_CODE_MAX,
  BOOKING_KINDS,
  BOOKING_NOTES_MAX,
  BOOKING_TITLE_MAX,
  BOOKING_URL_MAX,
  sortBookings,
  type BookingDto,
  type BookingKind,
} from "@/modules/trips/domain/booking";
import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { formatLocalDateTime } from "@/modules/trips/ui/bookings/booking-format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export const BOOKING_ICONS: Record<BookingKind, LucideIcon> = {
  flight: Plane,
  train: TrainFront,
  bus: Bus,
  car: Car,
  stay: BedDouble,
  activity: Ticket,
  other: TicketsPlane,
};

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";
const field = "grid gap-1.5 text-sm font-semibold";

interface Draft {
  kind: BookingKind;
  title: string;
  confirmationCode: string;
  startsAt: string;
  endsAt: string;
  address: string;
  url: string;
  notes: string;
}

const emptyDraft: Draft = {
  kind: "flight",
  title: "",
  confirmationCode: "",
  startsAt: "",
  endsAt: "",
  address: "",
  url: "",
  notes: "",
};

/** Điền form từ một đặt chỗ có sẵn. */
function draftOf(booking: BookingDto): Draft {
  return {
    kind: booking.kind,
    title: booking.title,
    confirmationCode: booking.confirmationCode ?? "",
    startsAt: booking.startsAt ?? "",
    endsAt: booking.endsAt ?? "",
    address: booking.address ?? "",
    url: booking.url ?? "",
    notes: booking.notes ?? "",
  };
}

/** Đổi form thành body gửi API (ô trống thành null). */
function bodyOf(draft: Draft) {
  const orNull = (value: string) => (value.trim() ? value.trim() : null);
  return {
    kind: draft.kind,
    title: draft.title.trim(),
    confirmationCode: orNull(draft.confirmationCode),
    startsAt: orNull(draft.startsAt),
    endsAt: orNull(draft.endsAt),
    address: orNull(draft.address),
    url: orNull(draft.url),
    notes: orNull(draft.notes),
  };
}

export interface TripBookingsProps {
  tripId: string;
  currentUserId: string;
  isOwner: boolean;
  initialBookings: BookingDto[];
}

/** Plan 41 L5: các đặt chỗ của chuyến đi (vé, chỗ ở, mã đặt chỗ) trên trang Tổng quan. */
export function TripBookings({
  tripId,
  currentUserId,
  isOwner,
  initialBookings,
}: TripBookingsProps) {
  const locale = useLocale();
  const t = tripsMessages[locale].bookings;
  const [bookings, setBookings] = React.useState(() => sortBookings(initialBookings));
  // null: no form; "new": adding; otherwise the id being edited.
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft>(emptyDraft);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const formId = React.useId();
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}/bookings`;

  /** Gửi một yêu cầu và trả về JSON, hoặc báo lỗi rồi trả null. */
  async function send(url: string, init: RequestInit): Promise<unknown | null> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        ...init,
        headers: init.body ? { "content-type": "application/json" } : undefined,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        setError(tripApiErrorText(locale, body?.error, t.failed));
        return null;
      }
      return response.status === 204 ? true : await response.json();
    } catch {
      setError(t.failed);
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** Lưu form: thêm mới hoặc sửa. */
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    const isNew = editing === "new";
    // Gọi API POST /api/v1/trips/[tripId]/bookings hoặc PATCH .../bookings/[bookingId]: lưu đặt chỗ.
    const saved = (await send(isNew ? base : `${base}/${encodeURIComponent(editing ?? "")}`, {
      method: isNew ? "POST" : "PATCH",
      body: JSON.stringify(bodyOf(draft)),
    })) as BookingDto | null;
    if (!saved) return;
    setBookings((current) =>
      sortBookings(
        isNew ? [...current, saved] : current.map((b) => (b.id === saved.id ? saved : b)),
      ),
    );
    setEditing(null);
    setDraft(emptyDraft);
  }

  /** Xóa một đặt chỗ. */
  async function remove(booking: BookingDto) {
    // Gọi API DELETE /api/v1/trips/[tripId]/bookings/[bookingId]: xóa đặt chỗ.
    if (await send(`${base}/${encodeURIComponent(booking.id)}`, { method: "DELETE" })) {
      setBookings((current) => current.filter((entry) => entry.id !== booking.id));
    }
  }

  /** Sao chép mã đặt chỗ vào bộ nhớ tạm. */
  async function copyCode(booking: BookingDto) {
    if (!booking.confirmationCode) return;
    try {
      await navigator.clipboard.writeText(booking.confirmationCode);
      setCopied(booking.id);
    } catch {
      setCopied(null);
    }
  }

  /** Cập nhật một ô của form. */
  const set =
    (key: keyof Draft) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

  const form = (
    /* Form thêm hoặc sửa đặt chỗ */
    <form
      onSubmit={save}
      className="mt-4 grid gap-3 rounded-control bg-surface-muted p-4 sm:grid-cols-2"
    >
      <label className={field}>
        {t.kind}
        <select
          value={draft.kind}
          onChange={set("kind")}
          className="min-h-11 rounded-control border border-border bg-surface px-3 text-sm font-normal"
        >
          {BOOKING_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t.kinds[kind]}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {t.title}
        <Input
          value={draft.title}
          onChange={set("title")}
          maxLength={BOOKING_TITLE_MAX}
          placeholder={t.titlePlaceholder}
          required
        />
      </label>
      <label className={field}>
        {t.code}
        <Input
          value={draft.confirmationCode}
          onChange={set("confirmationCode")}
          maxLength={BOOKING_CODE_MAX}
          autoComplete="off"
        />
      </label>
      <label className={field}>
        {t.url}
        <Input
          type="url"
          value={draft.url}
          onChange={set("url")}
          maxLength={BOOKING_URL_MAX}
          placeholder="https://"
        />
      </label>
      <label className={field}>
        {t.startsAt}
        <Input type="datetime-local" value={draft.startsAt} onChange={set("startsAt")} />
      </label>
      <label className={field}>
        {t.endsAt}
        <Input
          type="datetime-local"
          value={draft.endsAt}
          min={draft.startsAt || undefined}
          onChange={set("endsAt")}
        />
      </label>
      <label className={`${field} sm:col-span-2`}>
        {t.address}
        <Input value={draft.address} onChange={set("address")} maxLength={BOOKING_ADDRESS_MAX} />
      </label>
      <label className={`${field} sm:col-span-2`}>
        {t.notes}
        <textarea
          value={draft.notes}
          onChange={set("notes")}
          maxLength={BOOKING_NOTES_MAX}
          rows={2}
          className="rounded-control border border-border bg-surface px-3 py-2 text-sm font-normal"
        />
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {/* Nút Lưu đặt chỗ */}
        <Button type="submit" size="sm" disabled={busy}>
          {t.save}
        </Button>
        {/* Nút Hủy */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setEditing(null);
            setDraft(emptyDraft);
            setError(null);
          }}
        >
          {t.cancel}
        </Button>
      </div>
    </form>
  );

  return (
    <section className={`${panel} mt-6`} aria-labelledby={`${formId}-heading`} id="trip-bookings">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`${formId}-heading`}
          className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
        >
          <TicketsPlane aria-hidden="true" className="size-6" />
          {t.heading}
        </h2>
        {editing === null ? (
          /* Nút Thêm đặt chỗ */
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setDraft(emptyDraft);
              setEditing("new");
            }}
          >
            <Plus aria-hidden="true" /> {t.add}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>
      {editing === "new" ? form : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-foreground">
          {error}
        </p>
      ) : null}
      {bookings.length === 0 && editing !== "new" ? (
        <p className="mt-4 text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {bookings.map((booking) => {
            const Icon = BOOKING_ICONS[booking.kind];
            const canManage = booking.createdBy === currentUserId || isOwner;
            if (editing === booking.id) return <li key={booking.id}>{form}</li>;
            return (
              <li key={booking.id} className="flex gap-3 rounded-control bg-surface-muted p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t.kinds[booking.kind]}
                  </p>
                  <h3 className="font-bold">{booking.title}</h3>
                  {booking.startsAt ? (
                    <p className="text-sm text-secondary-foreground">
                      {formatLocalDateTime(locale, booking.startsAt)}
                      {booking.endsAt
                        ? ` ${t.until(formatLocalDateTime(locale, booking.endsAt))}`
                        : ""}
                    </p>
                  ) : null}
                  {booking.confirmationCode ? (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-muted-foreground">{t.code}:</span>
                      <code className="rounded bg-surface px-1.5 py-0.5 font-mono font-bold tracking-wider">
                        {booking.confirmationCode}
                      </code>
                      {/* Nút sao chép mã đặt chỗ */}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t.copyCode(booking.confirmationCode)}
                        onClick={() => void copyCode(booking)}
                      >
                        <Copy aria-hidden="true" />
                        {copied === booking.id ? <span role="status">{t.copied}</span> : null}
                      </Button>
                    </p>
                  ) : null}
                  {booking.address ? (
                    <p className="mt-1 text-sm text-muted-foreground">{booking.address}</p>
                  ) : null}
                  {booking.notes ? (
                    <p className="mt-1 whitespace-pre-line text-sm">{booking.notes}</p>
                  ) : null}
                  {booking.url ? (
                    <a
                      href={booking.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      <ExternalLink aria-hidden="true" className="size-3.5" /> {t.open}
                    </a>
                  ) : null}
                </div>
                {canManage ? (
                  <div className="flex shrink-0 flex-col gap-1">
                    {/* Nút sửa đặt chỗ */}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t.edit(booking.title)}
                      disabled={editing !== null}
                      onClick={() => {
                        setDraft(draftOf(booking));
                        setEditing(booking.id);
                      }}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    {/* Nút xóa đặt chỗ */}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t.remove(booking.title)}
                      disabled={busy}
                      onClick={() => void remove(booking)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
