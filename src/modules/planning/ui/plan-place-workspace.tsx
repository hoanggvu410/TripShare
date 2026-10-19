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
import { plural } from "@/shared/format/plural";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import type { CommentDto, PlaceDto, PlaceSearchResultDto } from "@/modules/planning/domain/dto";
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
}

export function PlanPlaceWorkspace({
  tripId,
  currentUserId,
  initialAccess,
  initialPlaces,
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

  function openPlace(placeId: string) {
    setSelectedId(placeId);
    setCreating(false);
    setEditing(false);
    setError(undefined);
    setSheetOpen(true);
    void loadComments(placeId);
  }

  function openCreate(coordinates?: { latitude: number; longitude: number }) {
    if (!canWrite) return;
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
        setSelectedId(created.id);
        setComments([]);
        setCreating(false);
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
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-primary">
            PLAN TOGETHER
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold leading-[1.2] tracking-tight sm:text-3xl">
            Where to, and when?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a place on the map or in the list to view details and comments.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {access.planMode === "VIEW" && access.currentUserRole === "MEMBER" ? (
            <Badge variant="neutral">View places only</Badge>
          ) : null}
          {canWrite ? (
            <Button onClick={() => openCreate()}>
              <Plus aria-hidden /> Add place
            </Button>
          ) : null}
        </div>
      </div>

      {!canWrite ? (
        <p className="mt-4 rounded-control border border-border bg-surface-muted px-4 py-3 text-sm">
          You can view the plan and comments; place editing is currently disabled.
        </p>
      ) : null}

      <div className="relative mt-5 h-[min(75vh,42rem)] min-h-[34rem] md:grid md:h-auto md:min-h-[40rem] md:grid-cols-[minmax(0,1.05fr)_minmax(20rem,.95fr)] md:items-start md:gap-5">
        <section
          aria-label="Plan list"
          className={cn(
            "absolute inset-x-0 bottom-0 z-[500] flex flex-col overflow-hidden rounded-t-card-lg border border-border bg-surface shadow-elevated transition-[height] duration-200 md:static md:h-auto md:overflow-visible md:rounded-card-lg md:shadow-card",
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
          <div className="px-4 py-3 md:px-5 md:py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold">Group plan</h3>
                <p className="text-sm text-muted-foreground">
                  {plural(places.length, "saved place")}
                </p>
              </div>
              <MapPin className="size-5 text-primary" aria-hidden />
            </div>
          </div>
          <div
            id="plan-list-content"
            className={cn(
              "min-h-0 flex-1 overflow-y-auto px-4 pb-5 md:overflow-visible md:px-5",
              !mobileListOpen && "hidden md:block",
            )}
          >
            <RealtimePlanBoundary
              tripId={tripId}
              places={places}
              onPlaceSelect={openPlace}
              onRouteChange={onRouteChange}
            />
            <section
              className="mt-6 border-t border-border pt-5"
              aria-labelledby="saved-places-heading"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 id="saved-places-heading" className="font-bold">
                  Saved places
                </h3>
                <span className="text-xs text-muted-foreground">
                  {plural(places.length, "place")}
                </span>
              </div>
              {places.length ? (
                <ul className="mt-3 space-y-2">
                  {places.map((place, index) => (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => openPlace(place.id)}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-3 rounded-control border p-3 text-left outline-none transition-colors hover:border-primary/40 hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring",
                          selectedId === place.id
                            ? "border-primary bg-primary-soft"
                            : "border-border",
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-fill text-xs font-bold text-primary-foreground">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{place.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {place.address ?? place.category ?? "Saved places"}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 rounded-card border border-dashed border-border bg-surface-muted p-6 text-center">
                  <MapPin className="mx-auto size-7 text-muted-foreground" aria-hidden />
                  <p className="mt-2 font-semibold">No places yet</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {canWrite
                      ? "Add your first place or select a location on the map."
                      : "Members with edit access can add places."}
                  </p>
                </div>
              )}
            </section>
          </div>
        </section>

        <Card
          padding="none"
          className="absolute inset-0 overflow-hidden md:sticky md:top-20 md:inset-auto"
        >
          <div className="hidden border-b border-border px-4 py-3 md:block">
            <p className="font-semibold">Trip map</p>
            <p className="text-xs text-muted-foreground">
              {canWrite
                ? "Select a map location to add a place."
                : "Pins show saved place locations."}
            </p>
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

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:w-[min(90vw,30rem)]"
          onEscapeKeyDown={keepSheetOpenForCombobox}
        >
          <SheetHeader>
            <SheetTitle>{creating ? "Add place" : (selected?.name ?? "Place details")}</SheetTitle>
            <SheetDescription>
              {creating
                ? "Save a real location to your group's trip."
                : (selected?.address ?? "Saved location and group comments.")}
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
              <label className="block text-sm font-medium">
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
              <label className="block text-sm font-medium">
                Address
                <Input
                  className="mt-1.5"
                  maxLength={500}
                  value={draft.address}
                  onChange={(event) => setDraft({ ...draft, address: event.target.value })}
                />
              </label>
              <label className="block text-sm font-medium">
                Place type
                <Input
                  className="mt-1.5"
                  maxLength={80}
                  value={draft.category}
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium">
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
                <label className="block text-sm font-medium">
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
                  onClick={() => (creating ? setSheetOpen(false) : setEditing(false))}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : selected ? (
            <>
              <dl className="grid grid-cols-2 gap-3 rounded-card bg-surface-muted p-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Place type</dt>
                  <dd className="mt-1 font-medium">{selected.category ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Coordinates</dt>
                  <dd className="mt-1 font-medium">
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
                  <MessageCircle className="size-5 text-primary" aria-hidden />
                  <h3 id="comments-heading" className="font-bold">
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
                    <li key={item.id} className="rounded-card border border-border p-3">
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
                  <label className="block text-sm font-medium">
                    Write a comment
                    <textarea
                      required
                      maxLength={2000}
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      className="mt-1.5 min-h-24 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Rating (optional)
                    <select
                      value={rating}
                      onChange={(event) => setRating(event.target.value)}
                      className="mt-1.5 h-10 w-full rounded-control border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
