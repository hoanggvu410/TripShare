import * as React from "react";
import { Clock3, GripVertical, MoreHorizontal, type LucideIcon } from "lucide-react";

import { planningMessages } from "@/modules/planning/ui/messages";
import type { Locale } from "@/shared/i18n/locales";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/utils";

export interface ItineraryItemProps extends React.HTMLAttributes<HTMLDivElement> {
  time: string;
  period?: string;
  title: string;
  category?: string;
  duration?: string;
  metadata?: string;
  note?: string;
  icon?: LucideIcon;
  selected?: boolean;
  readOnly?: boolean;
  canDrag?: boolean;
  onMenu?: () => void;
  /** Server-safe: no context read, so the ui-kit page can render it without a provider. */
  locale?: Locale;
}

/** Một dòng hoạt động trong lịch trình. */
export function ItineraryItem({
  time,
  period,
  title,
  category,
  duration,
  metadata,
  note,
  icon: Icon = Clock3,
  selected = false,
  readOnly = false,
  canDrag = false,
  onMenu,
  locale = "en",
  className,
  ...props
}: ItineraryItemProps) {
  const t = planningMessages[locale].itinerary;
  return (
    <Card
      variant="interactive"
      className={cn(
        "grid grid-cols-[auto_1fr_auto] items-center gap-4 p-4",
        selected && "border-primary bg-primary-soft shadow-card",
        readOnly && "hover:translate-y-0",
        className,
      )}
      aria-current={selected || undefined}
      {...props}
    >
      <div className="flex items-center gap-2">
        {canDrag && !readOnly ? (
          /* Nút kéo để đổi thứ tự */
          <button
            type="button"
            className="cursor-grab rounded-control p-1 text-muted-foreground outline-none hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            aria-label={t.reorder(title)}
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        <div className="w-12 text-right">
          <p className="text-sm font-bold tabular-nums">{time}</p>
          {period ? <p className="text-[10px] text-muted-foreground">{period}</p> : null}
        </div>
        <span className="flex size-11 items-center justify-center rounded-control bg-yellow-soft text-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {category ? <Badge variant="primary">{category}</Badge> : null}
          {duration ? <span className="text-xs text-muted-foreground">{duration}</span> : null}
        </div>
        <h3 className="mt-1 truncate text-base font-bold">{title}</h3>
        {metadata ? <p className="mt-0.5 text-sm text-muted-foreground">{metadata}</p> : null}
        {note ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p> : null}
      </div>

      {/* Nút thao tác khác */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onMenu}
        disabled={readOnly && !onMenu}
        aria-label={t.moreActions(title)}
      >
        <MoreHorizontal aria-hidden="true" />
      </Button>
    </Card>
  );
}
