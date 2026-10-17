"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, LogOut, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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
      <Button onClick={create} disabled={pending} className="w-full sm:w-auto">
        <Link2 aria-hidden />
        {pending ? "Creating link…" : "Create invitation link"}
      </Button>
      {url ? (
        <div className="flex gap-2">
          <input
            readOnly
            value={url}
            aria-label="Trip invitation link"
            className="min-h-11 min-w-0 flex-1 rounded-control border border-border bg-surface-muted px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button variant="secondary" onClick={copy}>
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
          <Button variant="ghost" size="icon" aria-label={`Remove ${name} from the trip`}>
            <Trash2 aria-hidden />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {name} from the trip?</DialogTitle>
            <DialogDescription>
              This person will lose access immediately. Their account will not be deleted.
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
              You will lose access immediately. You can rejoin with a valid invitation link.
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
