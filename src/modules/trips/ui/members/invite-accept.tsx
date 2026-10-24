"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";

export function InviteAccept({ token, email }: { token: string; email?: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function join() {
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch("/api/v1/invites/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const payload = (await response.json()) as {
        tripId?: string;
        error?: { code?: string; message?: string };
      };
      if (!response.ok)
        throw new Error(payload.error?.message ?? "Could not accept the invitation.");
      if (!payload.tripId) throw new Error("Trip information was not received.");
      router.push(`/trips/${payload.tripId}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not accept the invitation.");
      setPending(false);
    }
  }
  return (
    <div>
      <h1 className="font-display text-[3.25rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[4.5rem]">
        You have a seat.
      </h1>
      <p className="mt-3 max-w-[46ch] text-lg text-secondary-foreground">
        Join to see the plan, add places and split the bills with the group.
      </p>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)_7.5rem] rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="min-w-0 p-5 sm:p-6">
          <p className="text-[0.8125rem] text-muted-foreground">Trip invitation</p>
          <p className="mt-1 font-display text-2xl font-extrabold leading-tight tracking-tight">
            Your next trip
          </p>
          <p className="mt-2 text-sm text-secondary-foreground">
            You will see the trip name, dates and plan as soon as you join.
          </p>
        </div>
        <div className="ticket-stub relative grid place-content-center rounded-r-card-lg px-3 pr-8 text-center sm:px-4 sm:pr-10">
          <span className="absolute -left-3.5 -top-[13px] size-[26px] rounded-full bg-background" />
          <span className="absolute -bottom-[13px] -left-3.5 size-[26px] rounded-full bg-background" />
          <span className="font-condensed text-3xl font-extrabold leading-none sm:text-4xl">
            Admit
          </span>
          <span className="mt-1 text-sm text-secondary-foreground">one</span>
        </div>
      </div>
      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-control bg-coral-soft px-4 py-3 text-sm font-semibold"
        >
          {error}
        </p>
      ) : null}
      <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button size="lg" onClick={join} disabled={pending}>
          {pending ? "Joining…" : "Join trip"}
        </Button>
        {email ? (
          <p className="text-sm text-muted-foreground">
            Joining as <span className="font-bold text-foreground">{email}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
