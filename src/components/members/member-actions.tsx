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
  if (!response.ok) throw new Error(payload?.error?.message ?? "Action failed.");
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
      if (!data?.inviteUrl) throw new Error("Invite link was not returned.");
      setUrl(data.inviteUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action failed.");
    } finally {
      setPending(false);
    }
  }
  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }
  return (
    <div className="grid gap-3">
      <Button onClick={create} disabled={pending}>
        <Link2 aria-hidden />
        {pending ? "Creating…" : "Create invite link"}
      </Button>
      {url ? (
        <div className="flex gap-2">
          <input
            readOnly
            value={url}
            aria-label="Invite link"
            className="min-w-0 flex-1 rounded-control border border-border bg-surface-muted px-3 text-sm"
          />
          <Button variant="secondary" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-coral">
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
      setError(caught instanceof Error ? caught.message : "Action failed.");
      setPending(false);
    }
  }
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name}`}>
            <Trash2 aria-hidden />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {name}?</DialogTitle>
            <DialogDescription>
              They will immediately lose access. Their account is not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" onClick={remove} disabled={pending}>
              {pending ? "Removing…" : "Remove member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {error ? (
        <p role="alert" className="text-xs text-coral">
          {error}
        </p>
      ) : null}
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
      setError(caught instanceof Error ? caught.message : "Action failed.");
      setPending(false);
    }
  }
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="destructive">
            <LogOut aria-hidden />
            Leave Trip
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave this trip?</DialogTitle>
            <DialogDescription>
              You will lose access immediately. A still-valid generic invite can be used to join
              again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" onClick={leave} disabled={pending}>
              {pending ? "Leaving…" : "Leave Trip"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {error ? (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      ) : null}
    </>
  );
}
