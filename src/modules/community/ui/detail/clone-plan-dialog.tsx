"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, Copy, LoaderCircle, MapPin } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import type { ClonePublicPlanRequest, CloneTripDto } from "@/modules/community/domain/dto";

export interface ClonePlanDialogProps {
  publicPlanId: string;
  title: string;
  destination: string;
  durationDays: number;
  isAuthenticated: boolean;
}

/** Controlled variant for callers that open the dialog themselves (e.g. the Explore card menu). */
export interface ControlledClonePlanDialogProps extends Omit<
  ClonePlanDialogProps,
  "isAuthenticated"
> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ApiErrorBody {
  error?: { message?: string };
}

async function readResponse(response: Response): Promise<ApiErrorBody & Partial<CloneTripDto>> {
  return ((await response.json().catch(() => null)) ?? {}) as ApiErrorBody & Partial<CloneTripDto>;
}

export function ClonePlanDialog({
  publicPlanId,
  title,
  destination,
  durationDays,
  isAuthenticated,
}: ClonePlanDialogProps) {
  const publicDetailPath = `/plans/${encodeURIComponent(publicPlanId)}`;

  if (!isAuthenticated) {
    return (
      <Button asChild size="lg" className="w-full sm:w-auto">
        <Link href={`/login?callbackUrl=${encodeURIComponent(publicDetailPath)}`}>
          <Copy aria-hidden="true" />
          Use this itinerary
        </Link>
      </Button>
    );
  }

  return (
    <AuthenticatedClonePlanDialog
      publicPlanId={publicPlanId}
      title={title}
      destination={destination}
      durationDays={durationDays}
    />
  );
}

export function ControlledClonePlanDialog(props: ControlledClonePlanDialogProps) {
  return <AuthenticatedClonePlanDialog {...props} />;
}

function AuthenticatedClonePlanDialog({
  publicPlanId,
  title,
  destination,
  durationDays,
  open: controlledOpen,
  onOpenChange,
}: Omit<ClonePlanDialogProps, "isAuthenticated"> & {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : uncontrolledOpen;
  const setOpen = (next: boolean) =>
    controlled ? onOpenChange?.(next) : setUncontrolledOpen(next);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const nameId = React.useId();
  const startDateId = React.useId();
  const currencyId = React.useId();
  const errorId = React.useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const payload: ClonePublicPlanRequest = {
      startDate: String(form.get("startDate") ?? ""),
      name,
      currency: String(form.get("currency") ?? "VND"),
    };

    setPending(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/clone`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = await readResponse(response);
      if (!response.ok || !body.id) {
        throw new Error(body.error?.message ?? "Couldn't create a trip from this itinerary.");
      }

      router.push(`/trips/${body.id}`);
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn't create a trip from this itinerary.",
      );
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (pending) return;
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      {controlled ? null : (
        <DialogTrigger asChild>
          <Button size="lg" className="w-full sm:w-auto">
            <Copy aria-hidden="true" />
            Use this itinerary
          </Button>
        </DialogTrigger>
      )}
      <DialogContent aria-busy={pending || undefined}>
        <DialogHeader>
          <DialogTitle>Create a trip from this itinerary</DialogTitle>
          <DialogDescription>You get a private copy to edit.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 rounded-card border border-border bg-surface-muted p-4 sm:grid-cols-2">
          <div className="flex min-w-0 items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Destination
              </p>
              <p className="mt-1 break-words text-sm font-semibold">{destination}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CalendarPlus className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Duration
              </p>
              <p className="mt-1 text-sm font-semibold">
                {durationDays} {durationDays === 1 ? "day" : "days"}
              </p>
            </div>
          </div>
        </div>

        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-semibold" htmlFor={nameId}>
            Trip name
            <Input
              id={nameId}
              name="name"
              defaultValue={title}
              required
              disabled={pending}
              autoComplete="off"
              aria-describedby={error ? errorId : undefined}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={startDateId}>
              Departure date
              <Input
                id={startDateId}
                name="startDate"
                type="date"
                required
                disabled={pending}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={currencyId}>
              Currency
              <Input
                id={currencyId}
                name="currency"
                defaultValue="VND"
                minLength={3}
                maxLength={3}
                pattern="[A-Za-z]{3}"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                title="Three-letter currency code, such as VND"
                disabled={pending}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
          </div>

          {error ? (
            <p
              id={errorId}
              role="alert"
              className="rounded-control border border-coral/30 bg-coral-soft px-3 py-2 text-sm text-foreground"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter className="border-t border-border pt-5">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Copy aria-hidden="true" />
              )}
              {pending ? "Creating trip…" : "Create private trip"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
