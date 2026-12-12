"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { toast } from "sonner";

import type { PublicPlanLikeDto } from "@/modules/community/domain/dto";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { COUNT_NOUNS } from "@/modules/community/ui/messages";
import { formatCompactCount } from "@/modules/community/ui/spend-label";
import { formatCount } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

export interface LikeButtonProps {
  publicPlanId: string;
  /** null for signed-out viewers: the button then links to sign-in. */
  initialLiked: boolean | null;
  initialCount: number;
  signInHref: string;
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

/** Nút thích plan. */
export function LikeButton({
  publicPlanId,
  initialLiked,
  initialCount,
  signInHref,
}: LikeButtonProps) {
  const [liked, setLiked] = React.useState(initialLiked === true);
  const [count, setCount] = React.useState(initialCount);
  const pending = React.useRef(false);
  const locale = useLocale();
  const t = engagementMessages[locale].like;
  const likes = formatCount(locale, count, COUNT_NOUNS.like);

  if (initialLiked === null) {
    return (
      /* Nút Thích (chưa đăng nhập) */
      <Button asChild variant="secondary" size="lg" className="w-full sm:w-auto">
        <Link href={signInHref} aria-label={t.signInLabel(likes)}>
          <Heart aria-hidden="true" />
          {t.like}
          <span className="tabular-nums">{formatCompactCount(count, locale)}</span>
        </Link>
      </Button>
    );
  }

  /** Bật tắt lượt thích và gọi API. */
  async function toggle() {
    if (pending.current) return;
    pending.current = true;
    const wasLiked = liked;
    const wasCount = count;
    setLiked(!wasLiked);
    setCount(Math.max(0, wasCount + (wasLiked ? -1 : 1)));

    try {
      // Gọi API PUT hoặc DELETE /api/v1/public-plans/{id}/like: thích, bỏ thích.
      const response = await fetch(
        `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/like`,
        {
          method: wasLiked ? "DELETE" : "PUT",
          // The like is shown at once (optimistic); keepalive lets the request finish even if the
          // visitor reloads or leaves the page right after the click.
          keepalive: true,
        },
      );
      const body = (await response.json().catch(() => null)) as
        (ErrorBody & Partial<PublicPlanLikeDto>) | null;
      if (!response.ok || typeof body?.liked !== "boolean" || typeof body.likeCount !== "number") {
        throw new LikeError(
          response.status === 429
            ? t.tooFast
            : apiErrorMessage(locale, body?.error?.code, body?.error?.message ?? t.failed),
        );
      }
      setLiked(body.liked);
      setCount(body.likeCount);
    } catch (cause) {
      setLiked(wasLiked);
      setCount(wasCount);
      toast.error(cause instanceof LikeError ? cause.message : t.failed);
    } finally {
      pending.current = false;
    }
  }

  return (
    /* Nút Thích */
    <Button
      type="button"
      variant="secondary"
      size="lg"
      aria-pressed={liked}
      aria-label={t.label(likes)}
      onClick={toggle}
      className="w-full sm:w-auto"
    >
      <Heart aria-hidden="true" className={cn(liked && "fill-current text-coral")} />
      {liked ? t.liked : t.like}
      <span className="tabular-nums">{formatCompactCount(count, locale)}</span>
    </Button>
  );
}

class LikeError extends Error {}
