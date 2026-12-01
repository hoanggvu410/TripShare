"use client";

import { useCallback, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react";

import { PlaceMapLoader } from "@/modules/planning/ui/place-map-loader";
import { PlaceSearch } from "@/modules/planning/ui/place-search";
import { RealtimePlanBoundary } from "@/modules/planning/ui/realtime-plan-boundary";
import type { PendingPlaceAddition } from "@/modules/planning/ui/collaborative-plan-workspace";
import { plural } from "@/shared/format/plural";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import type {
  CommentDto,
  ItineraryDto,
  PlaceDto,
  PlaceSearchResultDto,
} from "@/modules/planning/domain/dto";
import { cn } from "@/shared/utils";

interface PlanAccessState {
  currentUserRole: "OWNER" | "MEMBER";
  planMode: "VIEW" | "EDIT";
}

interface PlaceDraft {
  name: string;
  address: string;
  category: string;
  latitude: string;
  longitude: string;
}

const emptyDraft = (): PlaceDraft => ({
  name: "",
  address: "",
  category: "",
  latitude: "",
  longitude: "",
});

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    const message =
      response.status === 403
        ? "You do not have permission for this action. The plan may now be view-only."
        : response.status === 404
          ? "This content no longer exists. Please reload the page."
          : response.status === 400
            ? "Some information is invalid. Check the fields and try again."
            : "Could not complete the action. Please try again.";
    const error = new Error(message);
    Object.assign(error, { code: payload?.error?.code, status: response.status });
    throw error;
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

function isForbidden(error: unknown) {
  return error instanceof Error && "status" in error && error.status === 403;
}

function draftFromSearch(result: PlaceSearchResultDto): PlaceDraft {
  return {
    name: result.name,
    address: result.address ?? "",
    category: result.category ?? "",
    latitude: result.latitude.toFixed(6),
    longitude: result.longitude.toFixed(6),
  };
}

/** Centroid of the trip's saved places, used to bias place search; none without places. */
function searchBiasFor(places: PlaceDto[]) {
  if (!places.length) return undefined;
  const sum = places.reduce(
    (total, place) => ({
      latitude: total.latitude + place.latitude,
      longitude: total.longitude + place.longitude,
    }),
    { latitude: 0, longitude: 0 },
  );
  return { latitude: sum.latitude / places.length, longitude: sum.longitude / places.length };
}

/** Escape inside an open suggestion list closes the list, not the whole sheet. */
function keepSheetOpenForCombobox(event: KeyboardEvent) {
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    target.getAttribute("role") === "combobox" &&
    target.getAttribute("aria-expanded") === "true"
  ) {
    event.preventDefault();
  }
}

function draftFor(place: PlaceDto): PlaceDraft {
  return {
    name: place.name,
    address: place.address ?? "",
    category: place.category ?? "",
    latitude: String(place.latitude),
    longitude: String(place.longitude),
  };
}

export interface PlanPlaceWorkspaceProps {
  tripId: string;
  currentUserId: string;
  initialAccess: PlanAccessState;
  initialPlaces: PlaceDto[];
  /** Plan 36 G3: the database read model, shown read-only until realtime connects. */
  initialItinerary?: ItineraryDto | null;
}

export function PlanPlaceWorkspace({
  tripId,
  currentUserId,
  initialAccess,
  initialPlaces,
  initialItinerary = null,
}: PlanPlaceWorkspaceProps) {
  const [access, setAccess] = useState(initialAccess);
  const [places, setPlaces] = useState(initialPlaces);
  const [selectedId, setSelectedId] = useState<string>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<PlaceDraft>(emptyDraft);
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [routePlaceIds, setRoutePlaceIds] = useState<string[]>([]);
  // Plan 38 I-D10: "Add a new place…" from a day (and maybe a stop's Edit form) waits for the sheet.
  const [pendingDayId, setPendingDayId] = useState<string>();
  const [pendingItemId, setPendingItemId] = useState<string>();
  const [pendingAddition, setPendingAddition] = useState<PendingPlaceAddition | null>(null);
  const onPendingAdditionHandled = useCallback(() => setPendingAddition(null), []);

  const selected = places.find((place) => place.id === selectedId);
  const canWrite = access.currentUserRole === "OWNER" || access.planMode === "EDIT";
  const searchBias = useMemo(() => searchBiasFor(places), [places]);
  const onRouteChange = useCallback((ids: string[]) => {
    setRoutePlaceIds((current) => (current.join("|") === ids.join("|") ? current : ids));
  }, []);

  const refreshAccess = useCallback(async () => {
    try {
      const trip = await api<PlanAccessState>(`/api/v1/trips/${tripId}`);
      setAccess({ currentUserRole: trip.currentUserRole, planMode: trip.planMode });
    } catch {
      // The original mutation error remains the actionable message.
    }
  }, [tripId]);

  const loadComments = useCallback(
    async (placeId: string) => {
      setCommentsLoading(true);
      try {
        setComments(await api<CommentDto[]>(`/api/v1/trips/${tripId}/places/${placeId}/comments`));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load comments.");
      } finally {
        setCommentsLoading(false);
      }
    },
    [tripId],
  );

  function clearNewPlaceRequest() {
    setPendingDayId(undefined);
    setPendingItemId(undefined);
  }

  /** Closing the sheet without saving drops a pending "Add a new place…" request. */
  function onSheetOpenChange(open: boolean) {
    setSheetOpen(open);
    if (!open) clearNewPlaceRequest();
  }

  function openPlace(placeId: string) {
    clearNewPlaceRequest();
    setSelectedId(placeId);
    setCreating(false);
    setEditing(false);
    setError(undefined);
    setSheetOpen(true);
    void loadComments(placeId);
  }

  function openCreate(
    coordinates?: { latitude: number; longitude: number },
    request?: { dayId: string; itemId?: string },
  ) {
    if (!canWrite) return;
    setPendingDayId(request?.dayId);
    setPendingItemId(request?.itemId);
    setSelectedId(undefined);
    setCreating(true);
    setEditing(true);
    setDraft({
      ...emptyDraft(),
      latitude: coordinates ? coordinates.latitude.toFixed(6) : "",
      longitude: coordinates ? coordinates.longitude.toFixed(6) : "",
    });
    setError(undefined);
    setSheetOpen(true);
  }

  function startEdit() {
    if (!selected) return;
    setDraft(draftFor(selected));
    setEditing(true);
    setError(undefined);
  }

  async function savePlace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    const body = {
      name: draft.name,
      address: draft.address || null,
      category: draft.category || null,
      latitude: Number(draft.latitude),
      longitude: Number(draft.longitude),
    };
    try {
      if (creating) {
        const created = await api<PlaceDto>(`/api/v1/trips/${tripId}/places`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        setPlaces((current) => [...current, created]);
        setCreating(false);
        if (pendingDayId) {
          // Back to the plan: the new place goes into the day (or the Edit form) that asked.
          setPendingAddition({
            dayId: pendingDayId,
            placeId: created.id,
            ...(pendingItemId ? { itemId: pendingItemId } : {}),
          });
          clearNewPlaceRequest();
          setSheetOpen(false);
        } else {
          setSelectedId(created.id);
          setComments([]);
        }
      } else if (selected) {
        const updated = await api<PlaceDto>(`/api/v1/trips/${tripId}/places/${selected.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setPlaces((current) => current.map((place) => (place.id === updated.id ? updated : place)));
      }
      setEditing(false);
    } catch (cause) {
      if (isForbidden(cause)) {
        await refreshAccess();
        setEditing(false);
      }
      setError(cause instanceof Error ? cause.message : "Could not save the place.");
    } finally {
      setPending(false);
    }
  }

  async function removePlace() {
    if (!selected || !window.confirm(`Remove ${selected.name} from the trip?`)) return;
    setPending(true);
    setError(undefined);
    try {
      await api(`/api/v1/trips/${tripId}/places/${selected.id}`, { method: "DELETE" });
      setPlaces((current) => current.filter((place) => place.id !== selected.id));
      setSelectedId(undefined);
      setSheetOpen(false);
    } catch (cause) {
      if (isForbidden(cause)) await refreshAccess();
      setError(cause instanceof Error ? cause.message : "Could not remove the place.");
    } finally {
      setPending(false);
    }
  }

  async function addComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setPending(true);
    setError(undefined);
    try {
      const created = await api<CommentDto>(
        `/api/v1/trips/${tripId}/places/${selected.id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({ content: comment, ...(rating ? { rating: Number(rating) } : {}) }),
        },
      );
      setComments((current) => [...current, created]);
      setComment("");
      setRating("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post the comment.");
    } finally {
      setPending(false);
    }
  }

  async function removeComment(commentId: string) {
    if (!selected) return;
    setPending(true);
    setError(undefined);
    try {
      await api(`/api/v1/trips/${tripId}/places/${selected.id}/comments/${commentId}`, {
        method: "DELETE",
      });
      setComments((current) => current.filter((item) => item.id !== commentId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the comment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2rem]">
          Where to, and when?
        </h2>
        <div className="flex items-center gap-3">
          {access.planMode === "VIEW" && access.currentUserRole === "MEMBER" ? (
            <Badge variant="neutral">View places only</Badge>
          ) : null}
          {canWrite ? (
            <Button size="lg" onClick={() => openCreate()}>
              <Plus aria-hidden /> Add place
            </Button>
          ) : null}
        </div>
      </div>

      {!canWrite ? (
        <p className="mt-4 rounded-control bg-surface-muted px-4 py-3 text-sm font-semibold">
          Place editing is turned off.
        </p>
      ) : null}

      {/* `isolate` keeps the list's z-[500] and Leaflet's pane z-indexes inside this box, so
          portalled dialogs and sheets (z-50) always stay on top. */}
      <div className="relative isolate mt-5 h-[min(75vh,42rem)] min-h-[34rem] md:grid md:h-auto md:min-h-[40rem] md:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)] md:items-start md:gap-6">
        <section
          aria-label="Plan list"
          className={cn(
            "absolute inset-x-0 bottom-0 z-[500] flex flex-col overflow-hidden rounded-t-card-lg bg-surface shadow-elevated transition-[height] duration-200 md:static md:h-auto md:overflow-visible md:rounded-card-lg md:shadow-[inset_0_0_0_1px_var(--border)]",
            mobileListOpen ? "h-[min(72vh,39rem)]" : "h-36",
          )}
        >
          <button
            type="button"
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 border-b border-border text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:hidden"
            aria-expanded={mobileListOpen}
            aria-controls="plan-list-content"
            onClick={() => setMobileListOpen((open) => !open)}
          >
            {mobileListOpen ? (
              <ChevronDown className="size-4" aria-hidden />
            ) : (
              <ChevronUp className="size-4" aria-hidden />
            )}
            {mobileListOpen ? "Collapse list" : "Open plan list"}
          </button>
          <div className="px-4 py-3 md:px-6 md:pb-1 md:pt-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]">
                Group plan
              </h3>
              <p className="text-sm text-muted-foreground">
                {plural(places.length, "saved place")}
              </p>
            </div>
          </div>
          <div
            id="plan-list-content"
            className={cn(
              "min-h-0 flex-1 overflow-y-auto px-4 pb-5 md:overflow-visible md:px-6 md:pb-6",
              !mobileListOpen && "hidden md:block",
            )}
          >
            <RealtimePlanBoundary
              tripId={tripId}
              places={places}
              initialItinerary={initialItinerary}
              onPlaceSelect={openPlace}
              onRouteChange={onRouteChange}
              onRequestNewPlace={(dayId, itemId) => openCreate(undefined, { dayId, itemId })}
              pendingAddition={pendingAddition}
              onPendingAdditionHandled={onPendingAdditionHandled}
            />
            <section
              className="mt-8 border-t border-border pt-6"
              aria-labelledby="saved-places-heading"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3
                  id="saved-places-heading"
                  className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]"
                >
                  Saved places
                </h3>
                <span className="text-sm text-muted-foreground">
                  {plural(places.length, "place")}
                </span>
              </div>
              {places.length ? (
                <ul className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  {places.map((place, index) => (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => openPlace(place.id)}
                        className={cn(
                          "flex h-full min-h-14 w-full items-center gap-3 rounded-control p-3 text-left outline-none transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring",
                          selectedId === place.id
                            ? "bg-primary-soft shadow-[inset_0_0_0_2px_var(--primary)]"
                            : "bg-surface-muted hover:shadow-[inset_0_0_0_1px_var(--border-strong)]",
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground font-condensed text-sm font-extrabold text-background">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{place.name}</span>
                          <span className="block truncate text-[0.8125rem] text-muted-foreground">
                            {place.address ?? place.category ?? "Saved places"}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3.5 rounded-card border-2 border-dashed border-border p-6 text-center">
                  <MapPin className="mx-auto size-7 text-stamp" aria-hidden />
                  <p className="mt-2 font-condensed text-2xl font-extrabold">No places yet</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {canWrite ? "Add one or click the map." : "Only editors can add places."}
                  </p>
                </div>
              )}
            </section>
          </div>
        </section>

        <Card
          padding="none"
          className="absolute inset-0 overflow-hidden md:sticky md:top-20 md:inset-auto md:rounded-card-lg"
        >
          <div className="hidden border-b border-border px-5 py-3.5 md:block">
            <p className="font-display text-lg font-extrabold tracking-[-0.01em]">Trip map</p>
          </div>
          <div className="h-[min(75vh,42rem)] min-h-[34rem] md:h-[40rem] md:min-h-0">
            <PlaceMapLoader
              places={places}
              routePlaceIds={routePlaceIds}
              selectedId={selectedId}
              onSelect={openPlace}
              onLocationSelect={
                canWrite ? (latitude, longitude) => openCreate({ latitude, longitude }) : undefined
              }
            />
          </div>
        </Card>
      </div>

      <Sheet open={sheetOpen} onOpenChange={onSheetOpenChange}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:w-[min(90vw,30rem)]"
          onEscapeKeyDown={keepSheetOpenForCombobox}
        >
          <SheetHeader>
            <SheetTitle>{creating ? "Add place" : (selected?.name ?? "Place details")}</SheetTitle>
            <SheetDescription>
              {creating
                ? "Search or pick a spot on the map."
                : (selected?.address ?? "Saved place")}
            </SheetDescription>
          </SheetHeader>

          {error ? (
            <p
              role="alert"
              className="rounded-control bg-coral-soft px-3 py-2 text-sm text-foreground"
            >
              {error}
            </p>
          ) : null}

          {editing ? (
            <form className="space-y-4" onSubmit={savePlace}>
              {creating && canWrite ? (
                <PlaceSearch
                  tripId={tripId}
                  bias={searchBias}
                  onSelect={(result) => setDraft(draftFromSearch(result))}
                  autoFocus
                />
              ) : null}
              <label className="block text-sm font-semibold">
                Place name
                <Input
                  className="mt-1.5"
                  required
                  maxLength={160}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  autoFocus={!creating}
                />
              </label>
              <label className="block text-sm font-semibold">
                Address
                <Input
                  className="mt-1.5"
                  maxLength={500}
                  value={draft.address}
                  onChange={(event) => setDraft({ ...draft, address: event.target.value })}
                />
              </label>
              <label className="block text-sm font-semibold">
                Place type
                <Input
                  className="mt-1.5"
                  maxLength={80}
                  value={draft.category}
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-semibold">
                  Latitude
                  <Input
                    className="mt-1.5"
                    required
                    type="number"
                    min={-90}
                    max={90}
                    step="any"
                    value={draft.latitude}
                    onChange={(event) => setDraft({ ...draft, latitude: event.target.value })}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Longitude
                  <Input
                    className="mt-1.5"
                    required
                    type="number"
                    min={-180}
                    max={180}
                    step="any"
                    value={draft.longitude}
                    onChange={(event) => setDraft({ ...draft, longitude: event.target.value })}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={pending}>
                  {pending ? "Saving…" : "Save place"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => (creating ? onSheetOpenChange(false) : setEditing(false))}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : selected ? (
            <>
              <dl className="grid grid-cols-2 gap-3 rounded-control bg-surface-muted p-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Place type</dt>
                  <dd className="mt-1 font-bold">{selected.category ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Coordinates</dt>
                  <dd className="mt-1 font-bold">
                    {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
                  </dd>
                </div>
              </dl>
              {canWrite ? (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={startEdit}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                  <Button variant="destructive" disabled={pending} onClick={removePlace}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                </div>
              ) : null}

              <section aria-labelledby="comments-heading" className="border-t border-border pt-5">
                <div className="flex items-center gap-2">
                  <MessageCircle className="size-5 text-stamp" aria-hidden />
                  <h3
                    id="comments-heading"
                    className="font-display text-xl font-extrabold tracking-[-0.01em]"
                  >
                    Comments
                  </h3>
                </div>
                {commentsLoading ? (
                  <p className="mt-4 text-sm text-muted-foreground">Loading comments…</p>
                ) : null}
                {!commentsLoading && comments.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">No comments yet.</p>
                ) : null}
                <ul className="mt-4 space-y-3">
                  {comments.map((item) => (
                    <li key={item.id} className="rounded-control bg-surface-muted p-3.5">
                      <div className="flex items-start gap-3">
                        <Avatar
                          name={item.author.name ?? "Traveler"}
                          seed={item.author.userId}
                          src={item.author.image ?? undefined}
                          size="sm"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-semibold">
                              {item.author.name ?? "Traveler"}
                            </p>
                            {item.userId === currentUserId ? (
                              <button
                                type="button"
                                onClick={() => void removeComment(item.id)}
                                className="rounded-control p-1 text-muted-foreground hover:bg-coral-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label="Delete your comment"
                              >
                                <Trash2 className="size-4" aria-hidden />
                              </button>
                            ) : null}
                          </div>
                          {item.rating ? (
                            <p className="mt-1 flex items-center gap-1 text-xs text-foreground">
                              <Star className="size-3 fill-yellow text-yellow" aria-hidden />{" "}
                              {item.rating}/5
                            </p>
                          ) : null}
                          <p className="mt-2 text-sm leading-6">{item.content}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <form onSubmit={addComment} className="mt-5 space-y-3">
                  <label className="block text-sm font-semibold">
                    Write a comment
                    <textarea
                      required
                      maxLength={2000}
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      className="mt-1.5 min-h-24 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] font-normal outline-none hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
                    />
                  </label>
                  <label className="block text-sm font-semibold">
                    Rating (optional)
                    <select
                      value={rating}
                      onChange={(event) => setRating(event.target.value)}
                      className="mt-1.5 h-12 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-medium outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
                    >
                      <option value="">No rating</option>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" disabled={pending || !comment.trim()}>
                    Post comment
                  </Button>
                </form>
              </section>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
