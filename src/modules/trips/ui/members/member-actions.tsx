"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, LogOut, Trash2 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

async function request(path: string, method: string) {
  const response = await fetch(path, { method });
  const payload =
    response.status === 204
      ? null
      : ((await response.json()) as { inviteUrl?: string; error?: { message?: string } });
  if (!response.ok) throw new Error(payload?.error?.message ?? "Could not complete this action.");
  return payload;
}

export function InviteLinkButton({ tripId }: { tripId: string }) {
  const [url, setUrl] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  async function create() {
    setPending(true);
    setError(undefined);
    try {
      const data = await request(`/api/v1/trips/${tripId}/invites`, "POST");
      if (!data?.inviteUrl) throw new Error("Invitation link was not received.");
      setUrl(data.inviteUrl);
      setCopied(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create an invitation link.");
    } finally {
      setPending(false);
    }
  }
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError(undefined);
    } catch {
      setError("Could not copy automatically. Select and copy the link shown here.");
    }
  }
  return (
    <div className="grid gap-3">
      <Button size="lg" onClick={create} disabled={pending} className="w-full">
        <Link2 aria-hidden />
        {pending ? "Creating link…" : "Create invitation link"}
      </Button>
      {url ? (
        <div className="flex gap-2">
          <input
            readOnly
            value={url}
            aria-label="Trip invitation link"
            className="min-h-12 min-w-0 flex-1 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-sm text-secondary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button size="lg" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function RemoveMemberButton({
  tripId,
  userId,
  name,
}: {
  tripId: string;
  userId: string;
  name: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function remove() {
    setPending(true);
    setError(undefined);
    try {
      await request(`/api/v1/trips/${tripId}/members/${userId}`, "DELETE");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove the member.");
      setPending(false);
    }
  }
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove ${name} from the trip`}
            className="text-stamp"
          >
            <Trash2 aria-hidden />
            <span aria-hidden="true" className="max-sm:hidden">
              Remove
            </span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {name} from the trip?</DialogTitle>
            <DialogDescription>They lose access right away. Their account stays.</DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button variant="destructive" onClick={remove} disabled={pending}>
              {pending ? "Removing…" : "Remove member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function LeaveTripButton({ tripId }: { tripId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function leave() {
    setPending(true);
    setError(undefined);
    try {
      await request(`/api/v1/trips/${tripId}/leave`, "POST");
      router.push("/trips");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not leave the trip.");
      setPending(false);
    }
  }
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="secondary">
            <LogOut aria-hidden />
            Leave trip
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave this trip?</DialogTitle>
            <DialogDescription>
              You lose access right away. An invite link lets you rejoin.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button variant="destructive" onClick={leave} disabled={pending}>
              {pending ? "Leaving…" : "Leave trip"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
