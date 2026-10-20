"use client";

import * as React from "react";
import { Check, ImageIcon, RefreshCw, XCircle } from "lucide-react";

import { COVER_GROUPS, COVERS, getCover, isCoverKey } from "@/shared/covers/catalog";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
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
import { TripCover } from "@/shared/ui/trip-cover";
import { cn } from "@/shared/utils";

// M9-F5 (plan 26 §3.4): curated cover picker in "Manage & share". The cover is read from and
// written to the trips API (`GET /trips/:tripId`, `PUT /trips/:tripId/cover`); the server stays
// authoritative for the OWNER-only rule, the UI only mirrors it.

export type TripCoverState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; coverKey: string | null; canEdit: boolean };

interface TripCoverDto {
  coverKey: string | null;
  currentUserRole?: "OWNER" | "MEMBER";
}

async function readErrorMessage(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return body?.error?.message ?? fallback;
}

function tripUrl(tripId: string) {
  return `/api/v1/trips/${encodeURIComponent(tripId)}`;
}

/** Loads the Trip's current cover and role when "Manage & share" opens. */
export function useTripCover(tripId: string) {
  const [state, setState] = React.useState<TripCoverState>({ status: "loading" });
  const url = tripUrl(tripId);

  const load = React.useCallback(async () => {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Could not load the cover (${response.status}).`),
        );
      }
      const trip = (await response.json()) as TripCoverDto;
      setState({
        status: "ready",
        coverKey: trip.coverKey ?? null,
        canEdit: trip.currentUserRole === "OWNER",
      });
    } catch (cause) {
      setState({
        status: "error",
        message: cause instanceof Error ? cause.message : "Could not load the cover.",
      });
    }
  }, [url]);

  React.useEffect(() => {
    // The request reaches its first await before it can update component state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const retry = React.useCallback(() => {
    setState({ status: "loading" });
    void load();
  }, [load]);

  const setCoverKey = React.useCallback((coverKey: string | null) => {
    setState((current) => (current.status === "ready" ? { ...current, coverKey } : current));
  }, []);

  return { state, retry, setCoverKey };
}

function CoverOption({
  name,
  value,
  label,
  coverKey,
  destination,
  checked,
  disabled,
  onSelect,
}: {
  name: string;
  value: string;
  label: string;
  coverKey: string | null;
  destination: string;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={cn(
        "group relative grid cursor-pointer gap-2 rounded-card border border-border bg-surface p-1.5 transition-colors hover:border-primary/40",
        "has-[:checked]:border-primary has-[:checked]:bg-primary-soft",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="sr-only"
      />
      <TripCover
        coverKey={coverKey}
        destination={destination}
        size={800}
        sizes="(min-width: 640px) 14rem, 45vw"
        className="aspect-video w-full rounded-control"
      />
      <span className="flex min-h-6 items-center justify-between gap-2 px-1 pb-0.5 text-sm font-semibold leading-5">
        {label}
        <Check
          className="size-4 shrink-0 text-primary opacity-0 group-has-[:checked]:opacity-100"
          aria-hidden="true"
        />
      </span>
    </label>
  );
}

const NO_COVER_VALUE = "none";

export interface TripCoverSettingsProps {
  tripId: string;
  destination: string;
  state: TripCoverState;
  onRetry: () => void;
  onCoverChange: (coverKey: string | null) => void;
}

export function TripCoverSettings({
  tripId,
  destination,
  state,
  onRetry,
  onCoverChange,
}: TripCoverSettingsProps) {
  const headingId = React.useId();
  const radioName = React.useId();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const currentKey = state.status === "ready" ? state.coverKey : null;
  const currentLabel = getCover(currentKey)?.label ?? "No cover";
  const unchanged = draft === currentKey;

  const openChange = (nextOpen: boolean) => {
    if (saving) return;
    if (nextOpen) {
      // A key that left the catalog behaves like "No cover" (plan 26 §3.2).
      setDraft(isCoverKey(currentKey) ? currentKey : null);
      setSaveError(null);
      setNotice(null);
    }
    setPickerOpen(nextOpen);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.status !== "ready" || saving || unchanged) return;
    const previous = state.coverKey;
    const next = draft;

    setSaving(true);
    setSaveError(null);
    // Optimistic: the preview and the republish hint follow the choice while the request runs.
    onCoverChange(next);
    try {
      const response = await fetch(`${tripUrl(tripId)}/cover`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ coverKey: next }),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Could not save the cover (${response.status}).`),
        );
      }
      const trip = (await response.json()) as TripCoverDto;
      const saved = trip.coverKey ?? null;
      onCoverChange(saved);
      setPickerOpen(false);
      setNotice(saved ? `Cover set to ${getCover(saved)?.label ?? "a photo"}.` : "Cover removed.");
    } catch (cause) {
      onCoverChange(previous);
      setSaveError(cause instanceof Error ? cause.message : "Could not save the cover.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby={headingId} aria-busy={saving || undefined} className="min-w-0">
      <Card>
        <h2 id={headingId} className="font-bold">
          Cover photo
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Shown on My Trips, and on Explore once you share or republish the plan.
        </p>

        {state.status === "loading" ? (
          <div className="mt-4" role="status" aria-label="Loading cover photo">
            <span className="sr-only">Loading cover photo…</span>
            <div className="aspect-video w-full animate-pulse rounded-card bg-surface-muted" />
            <div className="mt-3 h-5 w-40 animate-pulse rounded bg-surface-muted" />
          </div>
        ) : state.status === "error" ? (
          <div className="mt-4 flex flex-col gap-3 rounded-card border border-coral/30 bg-coral-soft p-4 sm:flex-row sm:items-start">
            <XCircle className="size-5 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm leading-6" role="alert">
              {state.message}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          </div>
        ) : (
          <>
            <TripCover
              coverKey={state.coverKey}
              destination={destination}
              size={800}
              loading="eager"
              sizes="(min-width: 1024px) 30rem, 100vw"
              className="mt-4 aspect-video w-full rounded-card border border-border"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">
                <span className="text-muted-foreground">Current cover: </span>
                <span className="font-semibold">{currentLabel}</span>
              </p>
              {state.canEdit ? (
                <Dialog open={pickerOpen} onOpenChange={openChange}>
                  <DialogTrigger asChild>
                    <Button type="button" variant="secondary">
                      <ImageIcon aria-hidden="true" />
                      Change cover
                    </Button>
                  </DialogTrigger>
                  <DialogContent
                    className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto overscroll-contain"
                    onOpenAutoFocus={(event) => {
                      // Land on the selected option so arrow keys move from the current cover.
                      const checked = formRef.current?.querySelector<HTMLInputElement>(
                        "input[type=radio]:checked",
                      );
                      if (checked) {
                        event.preventDefault();
                        checked.focus();
                      }
                    }}
                  >
                    <DialogHeader>
                      <DialogTitle>Choose a cover photo</DialogTitle>
                      <DialogDescription>
                        Pick a photo for this trip. Choose “No cover” to use the destination
                        pattern.
                      </DialogDescription>
                    </DialogHeader>
                    <form
                      ref={formRef}
                      onSubmit={save}
                      aria-busy={saving || undefined}
                      className="grid gap-5"
                    >
                      <fieldset className="min-w-0 space-y-5">
                        <legend className="sr-only">Cover photo</legend>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <CoverOption
                            name={radioName}
                            value={NO_COVER_VALUE}
                            label="No cover"
                            coverKey={null}
                            destination={destination}
                            checked={draft === null}
                            disabled={saving}
                            onSelect={() => setDraft(null)}
                          />
                        </div>
                        {COVER_GROUPS.map((group) => (
                          <fieldset key={group.key} className="min-w-0">
                            <legend className="mb-3 text-sm font-semibold text-secondary-foreground">
                              {group.label}
                            </legend>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                              {COVERS.filter((cover) => cover.group === group.key).map((cover) => (
                                <CoverOption
                                  key={cover.key}
                                  name={radioName}
                                  value={cover.key}
                                  label={cover.label}
                                  coverKey={cover.key}
                                  destination={destination}
                                  checked={draft === cover.key}
                                  disabled={saving}
                                  onSelect={() => setDraft(cover.key)}
                                />
                              ))}
                            </div>
                          </fieldset>
                        ))}
                      </fieldset>

                      {saveError ? (
                        <p
                          className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
                          role="alert"
                        >
                          {saveError}
                        </p>
                      ) : null}

                      <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 border-t border-border bg-surface px-6 py-4">
                        <DialogClose asChild>
                          <Button type="button" variant="secondary" disabled={saving}>
                            Cancel
                          </Button>
                        </DialogClose>
                        <Button type="submit" disabled={saving || unchanged}>
                          {saving ? (
                            <RefreshCw className="animate-spin" aria-hidden="true" />
                          ) : null}
                          {saving ? "Saving…" : "Save cover"}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Only the trip owner can change the cover.
                </p>
              )}
            </div>
          </>
        )}
        <p role="status" className={cn("text-sm font-medium text-primary", notice && "mt-3")}>
          {notice}
        </p>
      </Card>
    </section>
  );
}
