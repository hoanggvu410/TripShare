"use client";

import { useId, useState, type ReactNode } from "react";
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
import { formatMoney } from "@/shared/money/format-money";

class RequestError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function request(path: string, method: string) {
  const response = await fetch(path, { method });
  const payload =
    response.status === 204
      ? null
      : ((await response.json()) as {
          inviteUrl?: string;
          error?: { code?: string; message?: string };
        });
  if (!response.ok)
    throw new RequestError(
      payload?.error?.message ?? "Could not complete this action.",
      payload?.error?.code,
    );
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

/** Plan 37 H-D1: a member's settlement balance. `amount` is absolute; `direction` says who owes. */
export interface MemberBalanceView {
  amount: string;
  currency: string;
  direction: "owes" | "owed";
}

type Router = ReturnType<typeof useRouter>;

/**
 * Shared submit logic of the leave and remove dialogs. A known balance, or a 409
 * OUTSTANDING_BALANCE from the server (the page did not know it), turns the confirm button into
 * the "anyway" variant, which sends `?confirmBalance=1`.
 */
function useDeparture(
  path: string,
  method: string,
  balance: MemberBalanceView | undefined,
  fallback: string,
  onDone: (router: Router) => void,
) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [balanceReported, setBalanceReported] = useState(false);
  const confirm = Boolean(balance) || balanceReported;
  async function submit() {
    setPending(true);
    setError(undefined);
    try {
      await request(confirm ? `${path}?confirmBalance=1` : path, method);
      onDone(router);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
      if (caught instanceof RequestError && caught.code === "OUTSTANDING_BALANCE") {
        setBalanceReported(true);
        router.refresh();
      }
      setPending(false);
    }
  }
  return { pending, error, confirm, submit };
}

/** Ids for the dialog description; the balance warning sits outside the header (full width). */
function useDescribedBy(balance: MemberBalanceView | undefined) {
  const description = useId();
  const warning = useId();
  return { description, warning, describedBy: balance ? `${description} ${warning}` : description };
}

function BalanceWarning({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className="text-pretty rounded-control bg-coral-soft px-4 py-3 text-sm font-semibold leading-6 text-foreground"
    >
      {children}
    </p>
  );
}

export function RemoveMemberButton({
  tripId,
  userId,
  name,
  balance,
}: {
  tripId: string;
  userId: string;
  name: string;
  balance?: MemberBalanceView;
}) {
  const { pending, error, confirm, submit } = useDeparture(
    `/api/v1/trips/${tripId}/members/${userId}`,
    "DELETE",
    balance,
    "Could not remove the member.",
    (router) => router.refresh(),
  );
  const ids = useDescribedBy(balance);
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
        <DialogContent aria-describedby={ids.describedBy}>
          <DialogHeader>
            <DialogTitle>Remove {name} from the trip?</DialogTitle>
            <DialogDescription id={ids.description}>
              They lose access right away. Their account stays.{" "}
              {"They can't rejoin with an old invite link."}
            </DialogDescription>
          </DialogHeader>
          {balance ? (
            <BalanceWarning id={ids.warning}>
              {name} {balance.direction === "owes" ? "still owes" : "is still owed"}{" "}
              {formatMoney(balance.amount, balance.currency)}. It stays in Settle up after they
              leave.
            </BalanceWarning>
          ) : null}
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
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending ? "Removing…" : confirm ? "Remove anyway" : "Remove member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function LeaveTripButton({
  tripId,
  balance,
}: {
  tripId: string;
  balance?: MemberBalanceView;
}) {
  const { pending, error, confirm, submit } = useDeparture(
    `/api/v1/trips/${tripId}/leave`,
    "POST",
    balance,
    "Could not leave the trip.",
    (router) => {
      router.push("/trips");
      router.refresh();
    },
  );
  const ids = useDescribedBy(balance);
  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="secondary">
            <LogOut aria-hidden />
            Leave trip
          </Button>
        </DialogTrigger>
        <DialogContent aria-describedby={ids.describedBy}>
          <DialogHeader>
            <DialogTitle>Leave this trip?</DialogTitle>
            <DialogDescription id={ids.description}>
              You lose access right away. An invite link lets you rejoin.
            </DialogDescription>
          </DialogHeader>
          {balance ? (
            <BalanceWarning id={ids.warning}>
              {balance.direction === "owes" ? "You still owe" : "Others still owe you"}{" "}
              {formatMoney(balance.amount, balance.currency)}. It stays in Settle up after you
              leave.
            </BalanceWarning>
          ) : null}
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
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending ? "Leaving…" : confirm ? "Leave anyway" : "Leave trip"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
