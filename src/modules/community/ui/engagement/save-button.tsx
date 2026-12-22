"use client";

import * as React from "react";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { toast } from "sonner";

import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

export interface SaveButtonProps {
  publicPlanId: string;
  signInHref: string;
  /** false: the button links to sign-in and asks the server nothing. */
  signedIn: boolean;
}

/** Plan 41 L12: nút lưu plan để dùng sau (riêng tư, không đếm). */
export function SaveButton({ publicPlanId, signInHref, signedIn }: SaveButtonProps) {
  const locale = useLocale();
  const t = engagementMessages[locale].save;
  const [saved, setSaved] = React.useState<boolean | null>(null);
  const [pending, setPending] = React.useState(false);
  const url = `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/save`;

  React.useEffect(() => {
    if (!signedIn) return;
    let active = true;
    // Gọi API GET /api/v1/public-plans/{id}/save: người xem đã lưu plan này chưa.
    fetch(url, { headers: { accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { saved?: boolean } | null) => {
        if (active) setSaved(body?.saved === true);
      })
      .catch(() => {
        if (active) setSaved(false);
      });
    return () => {
      active = false;
    };
  }, [url, signedIn]);

  if (!signedIn) {
    return (
      /* Nút Lưu (chưa đăng nhập) */
      <Button asChild variant="ghost" size="lg" className="w-full sm:w-auto">
        <Link href={signInHref} aria-label={t.signInLabel}>
          <Bookmark aria-hidden="true" />
          {t.save}
        </Link>
      </Button>
    );
  }

  /** Bật tắt lưu plan và gọi API. */
  async function toggle() {
    if (pending || saved === null) return;
    const was = saved;
    setSaved(!was);
    setPending(true);
    try {
      // Gọi API PUT hoặc DELETE /api/v1/public-plans/{id}/save: lưu, bỏ lưu.
      const response = await fetch(url, { method: was ? "DELETE" : "PUT" });
      const body = (await response.json().catch(() => null)) as { saved?: boolean } | null;
      if (!response.ok || typeof body?.saved !== "boolean")
        throw new Error(String(response.status));
      setSaved(body.saved);
      toast.success(body.saved ? t.savedToast : t.removedToast);
    } catch {
      setSaved(was);
      toast.error(t.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    /* Nút Lưu plan */
    <Button
      type="button"
      variant="ghost"
      size="lg"
      aria-pressed={saved === true}
      disabled={saved === null || pending}
      onClick={() => void toggle()}
      className="w-full sm:w-auto"
    >
      <Bookmark aria-hidden="true" className={cn(saved && "fill-current text-primary")} />
      {saved ? t.saved : t.save}
    </Button>
  );
}
