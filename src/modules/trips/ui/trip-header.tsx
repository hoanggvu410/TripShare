import * as React from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, MapPin, MoreHorizontal, Share2 } from "lucide-react";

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
  return (
    <section className={cn("py-5", className)} aria-labelledby="trip-title" {...props}>
      {showBackLink ? (
        <Link
          href={backHref}
          className="mb-3 inline-flex min-h-11 items-center gap-1 rounded-control text-sm font-medium text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Back to My Trips
        </Link>
      ) : null}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1
              id="trip-title"
              className="font-display text-3xl font-bold tracking-tight sm:text-4xl"
            >
              {title}
            </h1>
            {status ? <Badge variant="primary">{status}</Badge> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden="true" />
              {destination}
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
            <Button variant="secondary" size="sm" onClick={onShare}>
              <Share2 aria-hidden="true" />
              Share
            </Button>
          ) : null}
          {showMore ? (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={onMore}
              aria-label="More trip actions"
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
