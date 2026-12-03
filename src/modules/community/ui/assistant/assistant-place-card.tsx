"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ExternalLink, MapPin, Plus } from "lucide-react";

import type { AssistantPlaceDto } from "@/modules/community/domain/assistant";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";

/** The picked trip as the card needs it. `canEdit` comes from `canWritePlan(role, planMode)`. */
export interface AssistantCardTrip {
  id: string;
  name: string;
  canEdit: boolean;
}

export interface AssistantPlaceCardProps {
  place: AssistantPlaceDto;
  /** null when no trip is picked: the card then only offers the map link. */
  trip: AssistantCardTrip | null;
}

type AddState =
  | { status: "idle" }
  | { status: "adding" }
  | { status: "added" }
  | { status: "failed"; message: string };

const TRIP_LABEL_MAX = 24;

/** Rút gọn tên chuyến đi quá dài. */
function shortTripName(name: string): string {
  return name.length > TRIP_LABEL_MAX ? `${name.slice(0, TRIP_LABEL_MAX)}…` : name;
}

/**
 * A place the assistant mentioned (plan 32 §4.5): map link, and with a picked trip either "Add to
 * {trip}" (posts to the existing places route), "Already in this trip" or a view-only note.
 */
/** Thẻ địa điểm do trợ lý gợi ý. */
export function AssistantPlaceCard({ place, trip }: AssistantPlaceCardProps) {
  const t = useMessages(assistantMessages).card;
  const [add, setAdd] = React.useState<AddState>({ status: "idle" });

  /** Thêm địa điểm gợi ý vào chuyến đi. */
  async function addToTrip() {
    if (!trip || add.status === "adding") return;
    setAdd({ status: "adding" });
    try {
      // Gọi API POST /api/v1/trips/{tripId}/places: thêm địa điểm gợi ý.
      const response = await fetch(`/api/v1/trips/${encodeURIComponent(trip.id)}/places`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: place.name.slice(0, 160),
          address: place.address ? place.address.slice(0, 500) : null,
          latitude: place.latitude,
          longitude: place.longitude,
          category: place.category ? place.category.slice(0, 80) : null,
        }),
      });
      if (response.ok) {
        setAdd({ status: "added" });
      } else if (response.status === 403) {
        setAdd({ status: "failed", message: t.cannotEdit });
      } else if (response.status === 404) {
        setAdd({ status: "failed", message: t.gone });
      } else {
        setAdd({ status: "failed", message: t.addFailed });
      }
    } catch {
      setAdd({ status: "failed", message: t.addFailed });
    }
  }

  return (
    <li className="flex items-start gap-3 rounded-control bg-surface-muted p-3">
      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-stamp" />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-snug">{place.name}</p>
        {place.address ? (
          <p className="text-[0.8125rem] leading-snug text-muted-foreground">{place.address}</p>
        ) : null}
        {/* Link mở địa điểm trên bản đồ */}
        <a
          href={place.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.openMapLabel(place.name)}
          className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-sm text-[0.8125rem] font-bold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t.openMap}
          <ExternalLink aria-hidden="true" className="size-3" />
        </a>

        {trip ? (
          <div className="mt-2 text-[0.8125rem]">
            {place.alreadyInTrip ? (
              <p className="inline-flex items-center gap-1.5 font-semibold text-secondary-foreground">
                <Check aria-hidden="true" className="size-3.5" />
                {t.already}
              </p>
            ) : add.status === "added" ? (
              <p className="flex flex-wrap items-center gap-x-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Check aria-hidden="true" className="size-3.5 text-primary" />
                  {t.added}
                </span>
                {/* Link mở Kế hoạch của chuyến đi */}
                <Link
                  href={`/trips/${encodeURIComponent(trip.id)}/plan`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {t.openPlan}
                </Link>
              </p>
            ) : trip.canEdit ? (
              <div className="space-y-1.5">
                {/* Nút thêm địa điểm vào chuyến đi */}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={add.status === "adding"}
                  aria-busy={add.status === "adding" || undefined}
                  aria-label={t.addLabel({ place: place.name, trip: trip.name })}
                  onClick={addToTrip}
                >
                  <Plus aria-hidden="true" />
                  {add.status === "adding" ? t.adding : t.addTo(shortTripName(trip.name))}
                </Button>
                {add.status === "failed" ? (
                  <p role="alert" className="font-semibold text-coral">
                    {add.message}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-muted-foreground">{t.viewOnly}</p>
            )}
          </div>
        ) : null}
      </div>
    </li>
  );
}
