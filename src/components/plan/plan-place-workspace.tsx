"use client";

import { useCallback, useMemo, useState } from "react";
import { MapPin, MessageCircle, Pencil, Plus, Star, Trash2 } from "lucide-react";

import { PlaceMapLoader } from "@/components/plan/place-map-loader";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { CommentDto, ItineraryDto, PlaceDto } from "@/domain/plan/dto";
import { cn } from "@/lib/utils";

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
    const error = new Error(payload?.error?.message ?? "The request could not be completed.");
    Object.assign(error, { code: payload?.error?.code, status: response.status });
    throw error;
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

function isForbidden(error: unknown) {
  return error instanceof Error && "status" in error && error.status === 403;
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
  itinerary: ItineraryDto;
}

export function PlanPlaceWorkspace({
  tripId,
  currentUserId,
  initialAccess,
  initialPlaces,
  itinerary,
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

  const selected = places.find((place) => place.id === selectedId);
  const canWrite = access.currentUserRole === "OWNER" || access.planMode === "EDIT";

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
      setError(cause instanceof Error ? cause.message : "Could not save this place.");
    } finally {
      setPending(false);
    }
  }

  async function removePlace() {
    if (!selected || !window.confirm(`Delete ${selected.name}?`)) return;
    setPending(true);
    setError(undefined);
    try {
      await api(`/api/v1/trips/${tripId}/places/${selected.id}`, { method: "DELETE" });
      setPlaces((current) => current.filter((place) => place.id !== selected.id));
      setSelectedId(undefined);
      setSheetOpen(false);
    } catch (cause) {
      if (isForbidden(cause)) await refreshAccess();
      setError(cause instanceof Error ? cause.message : "Could not delete this place.");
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
          body: JSON.stringify({ content: comment, rating: rating ? Number(rating) : null }),
        },
      );
      setComments((current) => [...current, created]);
      setComment("");
      setRating("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add your comment.");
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
      setError(cause instanceof Error ? cause.message : "Could not delete your comment.");
    } finally {
      setPending(false);
    }
  }

  const itineraryCount = useMemo(
    () => itinerary.days.reduce((total, day) => total + day.items.length, 0),
    [itinerary.days],
  );

  return (
    <>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Places & map</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a marker or place to view details and comments.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {access.planMode === "VIEW" && access.currentUserRole === "MEMBER" ? (
            <Badge variant="neutral">Read-only places</Badge>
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
          You can view this Plan, but Place editing is disabled. Comments remain available.
        </p>
      ) : null}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(20rem,.95fr)]">
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <p className="font-semibold">Trip map</p>
            <p className="text-xs text-muted-foreground">
              {canWrite
                ? "Click the map to start a Place at that location."
                : "Map markers use saved Place coordinates."}
            </p>
          </div>
          <div className="min-h-[32rem] lg:min-h-[40rem]">
            <PlaceMapLoader
              places={places}
              selectedId={selectedId}
              onSelect={openPlace}
              onLocationSelect={
                canWrite ? (latitude, longitude) => openCreate({ latitude, longitude }) : undefined
              }
            />
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold">Saved places</h3>
                <p className="mt-1 text-xs text-muted-foreground">{places.length} in this Trip</p>
              </div>
              <MapPin className="size-5 text-primary" aria-hidden />
            </div>
            {places.length ? (
              <ul className="mt-4 space-y-2">
                {places.map((place, index) => (
                  <li key={place.id}>
                    <button
                      type="button"
                      onClick={() => openPlace(place.id)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-control border p-3 text-left outline-none transition-colors hover:border-primary/40 hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring",
                        selectedId === place.id
                          ? "border-primary bg-primary-soft"
                          : "border-border",
                      )}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{place.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {place.address ?? place.category ?? "Saved coordinates"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-5 rounded-card border border-dashed border-border p-7 text-center">
                <MapPin className="mx-auto size-7 text-muted-foreground" aria-hidden />
                <p className="mt-3 font-semibold">No places yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {canWrite
                    ? "Add the first Place or click the map."
                    : "A collaborator can add Places when editing is enabled."}
                </p>
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-bold">Itinerary snapshot</h3>
              <Badge variant="outline">Read only</Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {itinerary.days.length
                ? `${itinerary.days.length} days and ${itineraryCount} scheduled places are materialized.`
                : "No itinerary has been materialized yet. Collaborative scheduling begins in M4."}
            </p>
          </Card>
        </div>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:w-[min(90vw,30rem)]">
          <SheetHeader>
            <SheetTitle>
              {creating ? "Add a place" : (selected?.name ?? "Place details")}
            </SheetTitle>
            <SheetDescription>
              {creating
                ? "Save a real location to this Trip."
                : (selected?.address ?? "Saved coordinates and Trip comments.")}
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
              <label className="block text-sm font-medium">
                Name
                <Input
                  className="mt-1.5"
                  required
                  maxLength={160}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  autoFocus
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
                Category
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
                  <dt className="text-muted-foreground">Category</dt>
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
                          src={item.author.image ?? undefined}
                          size="sm"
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
                    Add a comment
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
