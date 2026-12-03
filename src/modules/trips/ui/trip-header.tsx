"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, MapPin, MoreHorizontal, Share2 } from "lucide-react";

import { tripsMessages } from "@/modules/trips/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { AvatarStack, type AvatarProps } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

export interface TripHeaderProps extends React.HTMLAttributes<HTMLElement> {
  title: string;
  destination: string;
  dateRange: string;
  status?: string;
  members?: Array<Pick<AvatarProps, "name" | "src" | "alt" | "seed">>;
  backHref?: string;
  showBackLink?: boolean;
  onShare?: () => void;
  onMore?: () => void;
  canShare?: boolean;
  showMore?: boolean;
}

/** Phần đầu trang chuyến đi. */
export function TripHeader({
  title,
  destination,
  dateRange,
  status,
  members = [],
  backHref = "/trips",
  showBackLink = true,
  onShare,
  onMore,
  canShare = false,
  showMore = false,
  className,
  ...props
}: TripHeaderProps) {
  const t = useMessages(tripsMessages).header;
  return (
    /* Phần đầu trang chuyến đi */
    <section className={cn("pb-5 pt-3", className)} aria-labelledby="trip-title" {...props}>
      {showBackLink ? (
        /* Link quay lại */
        <Link
          href={backHref}
          className="mb-2 inline-flex min-h-11 items-center gap-1 rounded-control text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {t.back}
        </Link>
      ) : null}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1
              id="trip-title"
              className="font-display text-4xl font-extrabold leading-none tracking-[-0.03em] sm:text-[3.5rem]"
            >
              {title}
            </h1>
            {status ? <Badge variant="primary">{status}</Badge> : null}
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.9375rem] text-secondary-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 text-stamp" aria-hidden="true" />
              {t.to} <span className="font-semibold text-foreground">{destination}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden="true" />
              {dateRange}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {members.length > 0 ? <AvatarStack people={members} max={5} /> : null}
          {canShare ? (
            /* Nút Chia sẻ */
            <Button variant="secondary" size="sm" onClick={onShare}>
              <Share2 aria-hidden="true" />
              {t.share}
            </Button>
          ) : null}
          {showMore ? (
            /* Nút thao tác khác */
            <Button variant="secondary" size="icon-sm" onClick={onMore} aria-label={t.more}>
              <MoreHorizontal aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
