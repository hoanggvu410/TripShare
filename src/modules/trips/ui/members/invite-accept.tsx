"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UsersRound } from "lucide-react";

import { Button } from "@/shared/ui/button";

export function InviteAccept({ token }: { token: string }) {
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
    <div className="text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-control bg-primary-soft text-primary">
        <UsersRound aria-hidden />
      </span>
      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.12em] text-primary">
        Trip invitation
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-[1.2] tracking-[-0.02em]">
        Ready to go together?
      </h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        The trip remains private until you accept. Multiple signed-in people can use this link
        before it expires.
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-control border border-coral/40 bg-coral-soft p-3 text-sm"
        >
          {error}
        </p>
      ) : null}
      <Button className="mt-6 w-full" size="lg" onClick={join} disabled={pending}>
        {pending ? "Joining…" : "Join trip"}
      </Button>
    </div>
  );
}
