"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { toast } from "sonner";

import type { PublicPlanLikeDto } from "@/modules/community/domain/dto";
import { formatEngagementCount } from "@/modules/community/domain/engagement";
import { plural } from "@/shared/format/plural";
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
  error?: { message?: string };
}

export function LikeButton({
  publicPlanId,
  initialLiked,
  initialCount,
  signInHref,
}: LikeButtonProps) {
  const [liked, setLiked] = React.useState(initialLiked === true);
  const [count, setCount] = React.useState(initialCount);
  const pending = React.useRef(false);

  if (initialLiked === null) {
    return (
      <Button asChild variant="secondary" size="lg" className="w-full sm:w-auto">
        <Link
          href={signInHref}
          aria-label={`Sign in to like this itinerary, ${plural(count, "like")}`}
        >
          <Heart aria-hidden="true" />
          Like
          <span className="tabular-nums">{formatEngagementCount(count)}</span>
        </Link>
      </Button>
    );
  }

  async function toggle() {
    if (pending.current) return;
    pending.current = true;
    const wasLiked = liked;
    const wasCount = count;
    setLiked(!wasLiked);
    setCount(Math.max(0, wasCount + (wasLiked ? -1 : 1)));

    try {
      const response = await fetch(
        `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/like`,
        {
          method: wasLiked ? "DELETE" : "PUT",
        },
      );
      const body = (await response.json().catch(() => null)) as
        (ErrorBody & Partial<PublicPlanLikeDto>) | null;
      if (!response.ok || typeof body?.liked !== "boolean" || typeof body.likeCount !== "number") {
        throw new LikeError(
          response.status === 429
            ? "You're doing that too fast. Try again in a minute."
            : (body?.error?.message ?? "Couldn't update your like. Try again."),
        );
      }
      setLiked(body.liked);
      setCount(body.likeCount);
    } catch (cause) {
      setLiked(wasLiked);
      setCount(wasCount);
      toast.error(
        cause instanceof LikeError ? cause.message : "Couldn't update your like. Try again.",
      );
    } finally {
      pending.current = false;
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      aria-pressed={liked}
      aria-label={`${liked ? "Unlike" : "Like"} this itinerary, ${plural(count, "like")}`}
      onClick={toggle}
      className="w-full sm:w-auto"
    >
      <Heart aria-hidden="true" className={cn(liked && "fill-current text-coral")} />
      {liked ? "Liked" : "Like"}
      <span className="tabular-nums">{formatEngagementCount(count)}</span>
    </Button>
  );
}

class LikeError extends Error {}
