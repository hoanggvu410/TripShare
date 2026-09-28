"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UsersRound } from "lucide-react";

import { Button } from "@/components/ui/button";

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
      if (!response.ok) throw new Error(payload.error?.message ?? "Invite could not be accepted.");
      if (!payload.tripId) throw new Error("Trip was not returned.");
      router.push(`/trips/${payload.tripId}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Invite could not be accepted.");
      setPending(false);
    }
  }
  return (
    <div className="text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
        <UsersRound aria-hidden />
      </span>
      <h1 className="mt-5 text-3xl font-bold">Join this private trip?</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        Trip details remain private until you explicitly join. This reusable invite may be accepted
        by multiple signed-in travelers before it expires.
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
        {pending ? "Joining…" : "Join Trip"}
      </Button>
    </div>
  );
}
