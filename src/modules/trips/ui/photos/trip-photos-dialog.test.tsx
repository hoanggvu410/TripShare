import * as React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TripPhotoDto } from "@/modules/trips/domain/photos";

const prepare = vi.hoisted(() => ({ preparePhoto: vi.fn() }));
vi.mock("@/modules/trips/ui/photos/prepare-photo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/trips/ui/photos/prepare-photo")>()),
  preparePhoto: prepare.preparePhoto,
}));

import { TripPhotosDialog } from "@/modules/trips/ui/photos/trip-photos-dialog";
import { PreparePhotoError } from "@/modules/trips/ui/photos/prepare-photo";

const fetchMock = vi.fn<typeof fetch>();

function photo(index: number, overrides: Partial<TripPhotoDto> = {}): TripPhotoDto {
  return {
    id: `p${index}`,
    url: `https://photos.test/${index}.webp`,
    width: 1600,
    height: 1200,
    caption: null,
    position: index,
    createdAt: "2026-11-05T00:00:00.000Z",
    mine: true,
    addedBy: "Lan",
    shareable: true,
    blocked: false,
    ...overrides,
  };
}

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const errorResponse = (status: number, code: string, headers: Record<string, string> = {}) =>
  jsonResponse({ error: { code, message: "server words" } }, status, headers);

let latest: TripPhotoDto[];

function Harness({
  initial = [],
  isOwner = true,
  uploadsEnabled = true,
  pickOnOpen = false,
}: {
  initial?: TripPhotoDto[];
  isOwner?: boolean;
  uploadsEnabled?: boolean;
  pickOnOpen?: boolean;
}) {
  const [photos, setPhotos] = React.useState(initial);
  // A layout effect: `latest` must already be current when the DOM shows the change, or
  // an assertion right after `waitFor` can read the previous list on a slow runner (CI).
  React.useLayoutEffect(() => {
    latest = photos;
  });
  return (
    <TripPhotosDialog
      tripId="trip/1"
      open
      onOpenChange={() => undefined}
      photos={photos}
      setPhotos={setPhotos}
      isOwner={isOwner}
      uploadsEnabled={uploadsEnabled}
      pickOnOpen={pickOnOpen}
    />
  );
}

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const prepared = {
  blob: new Blob(["x"], { type: "image/webp" }),
  width: 800,
  height: 600,
  contentType: "image/webp",
};

beforeEach(() => {
  fetchMock.mockReset();
  prepare.preparePhoto.mockReset();
  prepare.preparePhoto.mockResolvedValue(prepared);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const dialog = () => screen.getByRole("dialog", { name: "Trip photos" });
const chooser = () => within(dialog()).getByLabelText("Choose photos");

describe("TripPhotosDialog", () => {
  it("lists the photos, marks the first as the cover and offers Make first on the others", () => {
    render(<Harness initial={[photo(0, { caption: "Lanterns" }), photo(1), photo(2)]} />);

    const items = within(dialog()).getAllByRole("listitem", { name: /^Photo \d$/ });
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByText("Cover")).toBeVisible();
    expect(within(items[0]!).getByText("Lanterns")).toBeVisible();
    expect(within(items[0]!).queryByRole("button", { name: /first/i })).not.toBeInTheDocument();
    expect(within(items[1]!).getByRole("button", { name: "Make photo 2 first" })).toBeVisible();
    expect(within(items[1]!).getByText("No caption")).toBeVisible();
    expect(within(dialog()).getByText("3 / 10")).toBeVisible();
    expect(
      within(dialog()).getByText(
        /Photos are resized and location data is removed\. When you share/,
      ),
    ).toBeVisible();
  });

  it("adds photos one after another with a state for each", async () => {
    const user = userEvent.setup();
    let release!: (response: Response) => void;
    fetchMock
      .mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)))
      .mockResolvedValueOnce(jsonResponse(photo(1), 201));
    render(<Harness initial={[]} />);

    await user.upload(chooser(), [file("a.jpg"), file("b.jpg")]);

    const uploads = within(dialog()).getByRole("status");
    expect(await within(uploads).findByText("Uploading…")).toBeVisible();
    expect(within(uploads).getByText("a.jpg")).toBeVisible();
    expect(within(uploads).queryByText("b.jpg")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "/api/v1/trips/trip%2F1/photos?width=800&height=600",
    );

    release(jsonResponse(photo(0), 201));
    await waitFor(() => expect(within(uploads).getAllByText("Added")).toHaveLength(2));
    expect(latest.map((item) => item.id)).toEqual(["p0", "p1"]);
    expect(within(dialog()).getByText("2 / 10")).toBeVisible();
    expect(prepare.preparePhoto).toHaveBeenCalledTimes(2);
  });

  it("explains an unsupported format and carries on with the next file", async () => {
    const user = userEvent.setup();
    prepare.preparePhoto
      .mockRejectedValueOnce(new PreparePhotoError("unsupported"))
      .mockResolvedValueOnce(prepared);
    fetchMock.mockResolvedValueOnce(jsonResponse(photo(0), 201));
    render(<Harness />);

    await user.upload(chooser(), [file("heic.heic"), file("ok.jpg")]);

    await screen.findByText("This photo format isn't supported here. Try a JPEG or PNG.");
    await waitFor(() => expect(latest).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops the batch on a rate limit and says how long to wait", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(429, "RATE_LIMITED", { "retry-after": "180" }));
    render(<Harness />);

    await user.upload(chooser(), [file("a.jpg"), file("b.jpg"), file("c.jpg")]);

    expect(
      await screen.findByText("You've added a lot of photos. Try again in 3 minutes."),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(within(dialog()).queryByText("b.jpg")).not.toBeInTheDocument();
    expect(latest).toHaveLength(0);
  });

  it("refuses files beyond ten and disables the button when the Trip is full", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(photo(9), 201));
    render(<Harness initial={Array.from({ length: 9 }, (_, index) => photo(index))} />);

    await user.upload(chooser(), [file("a.jpg"), file("b.jpg")]);

    await waitFor(() => expect(within(dialog()).getByText("10 / 10")).toBeVisible());
    expect(await screen.findByText("This trip already has 10 photos.")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(within(dialog()).getByRole("button", { name: "Add photos" })).toBeDisabled();
  });

  it("makes a photo first with an optimistic order, then the server's", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse([
        photo(2, { position: 0 }),
        photo(0, { position: 1 }),
        photo(1, { position: 2 }),
      ]),
    );
    render(<Harness initial={[photo(0), photo(1), photo(2)]} />);

    await user.click(within(dialog()).getByRole("button", { name: "Make photo 3 first" }));

    await waitFor(() => expect(latest.map((item) => item.id)).toEqual(["p2", "p0", "p1"]));
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/trips/trip%2F1/photos/order");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ photoIds: ["p2", "p0", "p1"] });
    const first = within(dialog()).getAllByRole("listitem", { name: /^Photo \d$/ })[0]!;
    expect(within(first).getByText("Cover")).toBeVisible();
  });

  it("puts the order back and says so when reordering fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(409, "PHOTO_ORDER_MISMATCH"));
    render(<Harness initial={[photo(0), photo(1)]} />);

    await user.click(within(dialog()).getByRole("button", { name: "Make photo 2 first" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The photo list changed. Reload and try again.",
    );
    expect(latest.map((item) => item.id)).toEqual(["p0", "p1"]);
  });

  it("saves a trimmed caption, clears an empty one and can be cancelled", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[photo(0, { caption: "Old" })]} />);

    await user.click(within(dialog()).getByRole("button", { name: "Edit caption of photo 1" }));
    const input = within(dialog()).getByRole("textbox", { name: "Caption of photo 1" });
    expect(input).toHaveValue("Old");
    expect(input).toHaveAttribute("maxlength", "80");
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(within(dialog()).queryByRole("textbox")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(jsonResponse(photo(0, { caption: "Hội An lanterns" })));
    await user.click(within(dialog()).getByRole("button", { name: "Edit caption of photo 1" }));
    await user.clear(within(dialog()).getByRole("textbox", { name: "Caption of photo 1" }));
    await user.type(
      within(dialog()).getByRole("textbox", { name: "Caption of photo 1" }),
      "  Hội An lanterns  ",
    );
    await user.click(within(dialog()).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(latest[0]?.caption).toBe("Hội An lanterns"));
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      caption: "Hội An lanterns",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(photo(0)));
    await user.click(within(dialog()).getByRole("button", { name: "Edit caption of photo 1" }));
    await user.clear(within(dialog()).getByRole("textbox", { name: "Caption of photo 1" }));
    await user.click(within(dialog()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(latest[0]?.caption).toBeNull());
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ caption: null });
  });

  it("asks before deleting, and deleting removes the photo and renumbers", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<Harness initial={[photo(0), photo(1), photo(2)]} />);

    await user.click(within(dialog()).getByRole("button", { name: "Delete photo 2" }));
    expect(
      within(dialog()).getByText(
        "Delete this photo? It is removed from the trip and from Explore.",
      ),
    ).toBeVisible();
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(within(dialog()).getByRole("button", { name: "Delete photo 2" }));
    await user.click(
      within(within(dialog()).getByRole("group", { name: "Delete photo 2?" })).getByRole("button", {
        name: "Delete",
      }),
    );

    await waitFor(() =>
      expect(latest.map((item) => [item.id, item.position])).toEqual([
        ["p0", 0],
        ["p2", 1],
      ]),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/v1/trips/trip%2F1/photos/p1");
  });

  it("keeps the photo and says so when a delete fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(403, "FORBIDDEN"));
    render(<Harness initial={[photo(0)]} />);

    await user.click(within(dialog()).getByRole("button", { name: "Delete photo 1" }));
    await user.click(
      within(within(dialog()).getByRole("group", { name: "Delete photo 1?" })).getByRole("button", {
        name: "Delete",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only the trip owner can change photos.",
    );
    expect(latest).toHaveLength(1);
  });

  it("hides adding, but not managing, when no store is configured", () => {
    render(<Harness initial={[photo(0)]} uploadsEnabled={false} />);

    expect(within(dialog()).queryByRole("button", { name: "Add photos" })).not.toBeInTheDocument();
    expect(
      within(dialog()).getByText(
        "Photo uploads are not available right now. You can still reorder or delete photos.",
      ),
    ).toBeVisible();
    expect(within(dialog()).getByRole("button", { name: "Delete photo 1" })).toBeVisible();
  });

  it("opens the file picker at once when asked to", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    render(<Harness pickOnOpen />);

    await waitFor(() => expect(click).toHaveBeenCalled());
  });

  it("shows an empty state", () => {
    render(<Harness />);

    expect(within(dialog()).getByText("No photos yet.")).toBeVisible();
  });
});

describe("TripPhotosDialog sharing and member photos (plan 41 L21)", () => {
  const share = (number: number) =>
    within(dialog()).getByRole("checkbox", { name: `Share photo ${number} on Explore` });

  it("turns sharing of a photo off and on", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(photo(0, { shareable: false })))
      .mockResolvedValueOnce(errorResponse(500, "INTERNAL"));
    render(<Harness initial={[photo(0)]} />);

    expect(share(1)).toBeChecked();
    await user.click(share(1));
    await waitFor(() => expect(share(1)).not.toBeChecked());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect([url, init?.method, init?.body]).toEqual([
      "/api/v1/trips/trip%2F1/photos/p0",
      "PATCH",
      JSON.stringify({ shareable: false }),
    ]);

    await user.click(share(1));
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(
      "Could not change sharing for this photo. Try again.",
    );
    expect(share(1)).not.toBeChecked();
  });

  it("does not let the owner share a photo a member kept private, nor anyone a blocked one", () => {
    render(
      <Harness
        initial={[
          photo(0, { mine: false, addedBy: "Minh", shareable: false }),
          photo(1, { mine: false, addedBy: "Minh" }),
          photo(2, { shareable: false, blocked: true }),
        ]}
      />,
    );
    expect(share(1)).toBeDisabled();
    expect(within(dialog()).getByText("Only Minh can share this photo.")).toBeVisible();
    expect(share(2)).toBeEnabled();
    expect(share(3)).toBeDisabled();
    expect(within(dialog()).getByText("Removed from Explore by a moderator.")).toBeVisible();
    expect(within(dialog()).getAllByText("Added by Minh")).toHaveLength(2);
  });

  it("gives a member the controls of their own photos only, and never the order", () => {
    render(
      <Harness isOwner={false} initial={[photo(0, { mine: false, addedBy: null }), photo(1)]} />,
    );
    const [theirs, mine] = within(dialog()).getAllByRole("listitem", { name: /^Photo \d$/ });
    expect(within(theirs!).queryByRole("button")).not.toBeInTheDocument();
    expect(within(theirs!).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(theirs!).getByText("Added by another member")).toBeVisible();
    expect(within(mine!).getByRole("button", { name: "Delete photo 2" })).toBeVisible();
    expect(within(mine!).getByRole("button", { name: "Edit caption of photo 2" })).toBeVisible();
    expect(within(mine!).queryByRole("button", { name: /first/ })).not.toBeInTheDocument();
    expect(within(dialog()).getByText(/Your photos stay inside the group unless/)).toBeVisible();
  });
});
