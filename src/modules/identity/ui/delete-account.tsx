"use client";

import * as React from "react";
import { signOut } from "next-auth/react";
import { Trash2 } from "lucide-react";

import type { AccountDeletionPreview } from "@/modules/identity/domain/account-deletion";
import { identityMessages } from "@/modules/identity/ui/messages";
import { writeSignedInHint } from "@/modules/identity/ui/viewer";
import { useMessages } from "@/shared/i18n/locale-provider";
import { clearOfflineData } from "@/shared/offline/clear-offline-data";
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
import { Input } from "@/shared/ui/input";

/** Nút và hộp thoại xóa tài khoản: liệt kê hậu quả, gõ lại email để xác nhận. */
export function DeleteAccount({
  email,
  preview,
}: {
  email: string;
  preview: AccountDeletionPreview;
}) {
  const t = useMessages(identityMessages).pages.profile;
  const id = React.useId();
  const [typed, setTyped] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const matches = typed.trim().toLowerCase() === email.trim().toLowerCase();
  const consequences = [
    preview.deletedTrips.length > 0 ? t.deleteTrips(preview.deletedTrips.join(", ")) : null,
    ...preview.transferredTrips.map((trip) =>
      t.deleteTransfer(trip.name, trip.newOwnerName ?? t.anotherMember),
    ),
    preview.leftTripCount > 0 ? t.deleteLeave(preview.leftTripCount) : null,
    preview.publishedPlanCount > 0 ? t.deletePlans(preview.publishedPlanCount) : null,
  ].filter((line): line is string => Boolean(line));

  /** Gửi yêu cầu xóa tài khoản rồi đăng xuất. */
  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (!matches || pending) return;
    setPending(true);
    setError(undefined);
    try {
      // Gọi API DELETE /api/v1/profile: xóa tài khoản của chính mình.
      const response = await fetch("/api/v1/profile", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmEmail: typed }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string };
        } | null;
        setError(body?.error?.code === "CONFIRMATION_MISMATCH" ? t.deleteMismatch : t.deleteFailed);
        setPending(false);
        return;
      }
      writeSignedInHint(false);
      // Plan 40 K4: trips saved for offline reading leave this device with the account.
      await clearOfflineData();
      await signOut({ redirectTo: "/" });
    } catch {
      setError(t.deleteFailed);
      setPending(false);
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && !pending) {
          setTyped("");
          setError(undefined);
        }
      }}
    >
      <DialogTrigger asChild>
        {/* Nút Xóa tài khoản của tôi */}
        <Button variant="destructive">
          <Trash2 aria-hidden />
          {t.deleteOpen}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={remove} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t.deleteTitle}</DialogTitle>
            <DialogDescription>{t.deleteDescription}</DialogDescription>
          </DialogHeader>
          <ul className="grid list-disc gap-1.5 pl-5 text-sm text-foreground">
            {(consequences.length > 0 ? consequences : [t.deleteNothing]).map((line) => (
              <li key={line}>{line}</li>
            ))}
            <li>{t.deleteCommunity}</li>
          </ul>
          <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor={`${id}-email`}>{t.deleteConfirmLabel(email)}</label>
            {/* Ô gõ lại email để xác nhận */}
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="rounded-control bg-coral-soft p-3 text-sm text-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              {/* Nút Hủy */}
              <Button type="button" variant="secondary" disabled={pending}>
                {t.cancel}
              </Button>
            </DialogClose>
            {/* Nút xác nhận Xóa vĩnh viễn tài khoản */}
            <Button type="submit" variant="destructive" disabled={!matches || pending}>
              {pending ? t.deleting : t.deleteConfirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
