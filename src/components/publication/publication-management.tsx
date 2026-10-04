"use client";

import * as React from "react";
import { CalendarClock, Globe2, RefreshCw, ShieldCheck, Upload, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface PublicPlanSnapshotV1 {
  schemaVersion: 1;
  places: Array<{
    key: string;
    name: string;
    address: string | null;
    latitude: number;
    longitude: number;
    category: string | null;
  }>;
  days: Array<{
    dayIndex: number;
    notes: string | null;
    items: Array<{
      placeKey: string;
      order: number;
      startTime: string | null;
      notes: string | null;
    }>;
  }>;
}

export interface PublicPlanManagementDto {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  author: { name: string };
  status: "PUBLISHED" | "UNPUBLISHED";
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  snapshot: PublicPlanSnapshotV1;
}

export interface PublicationManagementProps extends React.HTMLAttributes<HTMLElement> {
  tripId: string;
  tripName: string;
  destination: string;
  description?: string | null;
}

interface PublicationFields {
  title: string;
  destination: string;
  description: string;
}

type LoadState = "loading" | "ready" | "never-published" | "error";
type PendingAction = "publish" | "unpublish" | null;

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

function fieldsFromPublication(publication: PublicPlanManagementDto): PublicationFields {
  return {
    title: publication.title,
    destination: publication.destination,
    description: publication.description ?? "",
  };
}

async function readApiError(response: Response): Promise<ApiErrorBody> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  return body ?? {};
}

function errorMessage(response: Response, body: ApiErrorBody): string {
  return body.error?.message ?? `Request failed (${response.status}).`;
}

function formatPublicationDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function PublicationManagement({
  tripId,
  tripName,
  destination,
  description = null,
  className,
  ...props
}: PublicationManagementProps) {
  const initialFields = React.useMemo<PublicationFields>(
    () => ({ title: tripName, destination, description: description ?? "" }),
    [description, destination, tripName],
  );
  const [loadState, setLoadState] = React.useState<LoadState>("loading");
  const [publication, setPublication] = React.useState<PublicPlanManagementDto | null>(null);
  const [fields, setFields] = React.useState<PublicationFields>(initialFields);
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [mutationError, setMutationError] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const titleId = React.useId();
  const destinationId = React.useId();
  const descriptionId = React.useId();
  const baseUrl = `/api/v1/trips/${encodeURIComponent(tripId)}/publication`;
  const busy = pendingAction !== null;

  const fetchPublication = React.useCallback(async () => {
    try {
      const response = await fetch(baseUrl, { cache: "no-store" });
      if (response.ok) {
        const nextPublication = (await response.json()) as PublicPlanManagementDto;
        setPublication(nextPublication);
        setFields(fieldsFromPublication(nextPublication));
        setLoadState("ready");
        return;
      }

      const body = await readApiError(response);
      if (response.status === 404 && body.error?.code === "PUBLICATION_NOT_FOUND") {
        setPublication(null);
        setFields(initialFields);
        setLoadState("never-published");
        return;
      }

      throw new Error(errorMessage(response, body));
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Could not load publication settings.");
      setLoadState("error");
    }
  }, [baseUrl, initialFields]);

  React.useEffect(() => {
    // The request reaches its first await before it can update component state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchPublication();
  }, [fetchPublication]);

  const publish = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMutationError(null);
    setPendingAction("publish");

    try {
      const response = await fetch(baseUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: fields.title.trim(),
          destination: fields.destination.trim(),
          description: fields.description.trim() || null,
        }),
      });
      if (!response.ok) {
        const body = await readApiError(response);
        throw new Error(errorMessage(response, body));
      }

      const nextPublication = (await response.json()) as PublicPlanManagementDto;
      setPublication(nextPublication);
      setFields(fieldsFromPublication(nextPublication));
      setLoadState("ready");
    } catch (cause) {
      setMutationError(cause instanceof Error ? cause.message : "Could not publish this plan.");
    } finally {
      setPendingAction(null);
    }
  };

  const unpublish = async () => {
    setMutationError(null);
    setPendingAction("unpublish");

    try {
      const response = await fetch(baseUrl, { method: "DELETE" });
      if (!response.ok) {
        const body = await readApiError(response);
        throw new Error(errorMessage(response, body));
      }

      setPublication((current) =>
        current === null ? current : { ...current, status: "UNPUBLISHED" },
      );
      setConfirmOpen(false);
    } catch (cause) {
      setMutationError(cause instanceof Error ? cause.message : "Could not unpublish this plan.");
    } finally {
      setPendingAction(null);
    }
  };

  if (loadState === "loading") {
    return (
      <Card
        className={cn("overflow-hidden", className)}
        aria-busy="true"
        aria-label="Loading publication settings"
        {...props}
      >
        <div className="animate-pulse space-y-5" role="status">
          <span className="sr-only">Loading publication settings</span>
          <div className="h-10 w-10 rounded-control bg-primary-soft" />
          <div className="h-5 w-48 rounded bg-surface-muted" />
          <div className="h-4 w-full max-w-xl rounded bg-surface-muted" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-10 rounded-control bg-surface-muted" />
            <div className="h-10 rounded-control bg-surface-muted" />
          </div>
        </div>
      </Card>
    );
  }

  if (loadState === "error") {
    return (
      <Card className={cn("border-coral/30", className)} {...props}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-coral-soft text-coral">
            <XCircle aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">Publication settings are unavailable</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground" role="alert">
              {loadError}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setLoadError(null);
              setLoadState("loading");
              void fetchPublication();
            }}
          >
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      </Card>
    );
  }

  const isPublished = publication?.status === "PUBLISHED";
  const hasPublication = publication !== null;
  const submitLabel = hasPublication ? "Republish plan" : "Publish plan";
  const pendingLabel = hasPublication ? "Republishing…" : "Publishing…";

  return (
    <section
      className={cn("min-w-0", className)}
      aria-labelledby={`${titleId}-heading`}
      aria-busy={busy || undefined}
      {...props}
    >
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                <Globe2 aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <CardTitle id={`${titleId}-heading`}>Share this trip plan</CardTitle>
                <CardDescription className="mt-1 max-w-2xl">
                  Publish a privacy-safe copy of the current itinerary. Private members, expenses,
                  comments, exact dates, and internal IDs stay private.
                </CardDescription>
              </div>
            </div>
            <Badge variant={isPublished ? "primary" : hasPublication ? "outline" : "neutral"}>
              {isPublished ? "Published" : hasPublication ? "Unpublished" : "Not published"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          {publication ? (
            <div className="mb-5 flex flex-col gap-2 rounded-card border border-border bg-surface-muted p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-2 font-semibold">
                <CalendarClock className="size-4 text-primary" aria-hidden="true" />
                {isPublished ? "Published" : "Last published"}{" "}
                {formatPublicationDate(publication.publishedAt)}
              </span>
              <span className="text-muted-foreground">
                {publication.durationDays} {publication.durationDays === 1 ? "day" : "days"} · by{" "}
                {publication.author.name}
              </span>
            </div>
          ) : (
            <div className="mb-5 flex items-start gap-3 rounded-card border border-primary/15 bg-primary-soft p-4 text-sm leading-6 text-primary-hover">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <p>
                This plan has never been published. Review the public title and destination first.
              </p>
            </div>
          )}

          <form onSubmit={publish} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold" htmlFor={titleId}>
                Public title
                <Input
                  id={titleId}
                  name="title"
                  value={fields.title}
                  onChange={(event) =>
                    setFields((current) => ({ ...current, title: event.target.value }))
                  }
                  required
                  disabled={busy}
                  autoComplete="off"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold" htmlFor={destinationId}>
                Destination
                <Input
                  id={destinationId}
                  name="destination"
                  value={fields.destination}
                  onChange={(event) =>
                    setFields((current) => ({ ...current, destination: event.target.value }))
                  }
                  required
                  disabled={busy}
                  autoComplete="off"
                />
              </label>
            </div>

            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={descriptionId}>
              Description <span className="font-normal text-muted-foreground">(optional)</span>
              <textarea
                id={descriptionId}
                name="description"
                value={fields.description}
                onChange={(event) =>
                  setFields((current) => ({ ...current, description: event.target.value }))
                }
                disabled={busy}
                rows={3}
                className="min-h-24 w-full resize-y rounded-control border border-border bg-surface px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/80 hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60"
              />
            </label>

            {mutationError ? (
              <p
                className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
                role="alert"
              >
                {mutationError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-end">
              {isPublished ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => {
                    setMutationError(null);
                    setConfirmOpen(true);
                  }}
                >
                  Unpublish
                </Button>
              ) : null}
              <Button type="submit" disabled={busy}>
                {pendingAction === "publish" ? (
                  <RefreshCw className="animate-spin" aria-hidden="true" />
                ) : (
                  <Upload aria-hidden="true" />
                )}
                {pendingAction === "publish" ? pendingLabel : submitLabel}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Dialog
        open={confirmOpen}
        onOpenChange={(nextOpen) => {
          if (!busy) setConfirmOpen(nextOpen);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unpublish this plan?</DialogTitle>
            <DialogDescription>
              The retained publication can be reviewed and republished later. Your private trip is
              not changed.
            </DialogDescription>
          </DialogHeader>
          {mutationError ? (
            <p
              className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
              role="alert"
            >
              {mutationError}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
            >
              Keep published
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void unpublish()}
            >
              {pendingAction === "unpublish" ? (
                <RefreshCw className="animate-spin" aria-hidden="true" />
              ) : null}
              {pendingAction === "unpublish" ? "Unpublishing…" : "Confirm unpublish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
