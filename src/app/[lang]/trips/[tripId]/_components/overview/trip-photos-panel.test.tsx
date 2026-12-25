import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { TripPhotosPanel } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-photos-panel";
import type { TripPhotoDto } from "@/modules/trips/domain/photos";

const fetchMock = vi.fn<typeof fetch>();

const photo = (index: number): TripPhotoDto => ({
  id: `p${index}`,
  url: `https://photos.test/${index}.webp`,
  width: 1600,
  height: 1200,
  caption: index === 0 ? "Lanterns" : null,
  position: index,
  createdAt: "2026-11-05T00:00:00.000Z",
  mine: true,
  addedBy: "Lan",
  shareable: true,
  blocked: false,
});

function Panel(props: Partial<React.ComponentProps<typeof TripPhotosPanel>> = {}) {
  return (
    <TripPhotosPanel
      tripId="trip-1"
      tripName="Hội An weekend"
      destination="Hội An"
      initialPhotos={[photo(0), photo(1), photo(2)]}
      isOwner
      uploadsEnabled
      {...props}
    />
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TripPhotosPanel", () => {
  it("shows the stack, the count and a Manage button to the owner", async () => {
    const user = userEvent.setup();
    render(<Panel />);

    expect(screen.getByRole("heading", { name: "Photos" })).toBeVisible();
    expect(screen.getByText("3 / 10")).toBeVisible();
    expect(screen.getByText("Tap the photos to flip through them.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Photo 1 of 3. Show next photo" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Manage photos" }));
    expect(screen.getByRole("dialog", { name: "Trip photos" })).toBeVisible();
  });

  it("lets a member add photos to the stack", async () => {
    const user = userEvent.setup();
    const others = [photo(0), photo(1)].map((item) => ({ ...item, mine: false }));
    render(<Panel isOwner={false} initialPhotos={others} />);

    await user.click(screen.getByRole("button", { name: "Add photos" }));
    expect(screen.getByRole("dialog", { name: "Trip photos" })).toBeVisible();
  });

  it("shows members the stack without any control when they cannot add and own none", () => {
    const others = [photo(0), photo(1)].map((item) => ({ ...item, mine: false }));
    render(<Panel isOwner={false} uploadsEnabled={false} initialPhotos={others} />);

    expect(screen.getByRole("button", { name: /Show next photo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage photos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows one photo as a plain print", () => {
    render(<Panel initialPhotos={[photo(0)]} />);

    expect(screen.getByText("1 / 10")).toBeVisible();
    expect(screen.getByText("Your trip memory.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Show next photo/ })).not.toBeInTheDocument();
  });

  it("invites an owner with no photos to add some, and opens the dialog", async () => {
    const user = userEvent.setup();
    render(<Panel initialPhotos={[]} />);

    expect(screen.getByRole("heading", { name: "Add photos from this trip" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add photos" }));

    const dialog = await screen.findByRole("dialog", { name: "Trip photos" });
    expect(within(dialog).getByText("No photos yet.")).toBeVisible();
  });

  it("invites a member too when there are no photos", () => {
    render(<Panel initialPhotos={[]} isOwner={false} />);

    expect(screen.getByRole("heading", { name: "Add photos from this trip" })).toBeVisible();
    expect(screen.getByText(/Everyone in the trip can add some/)).toBeVisible();
  });

  it("shows nothing to an owner when there are no photos and uploads are off", () => {
    const { container } = render(<Panel initialPhotos={[]} uploadsEnabled={false} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("still lets the owner manage existing photos when uploads are off", async () => {
    const user = userEvent.setup();
    render(<Panel uploadsEnabled={false} />);

    await user.click(screen.getByRole("button", { name: "Manage photos" }));

    const dialog = screen.getByRole("dialog", { name: "Trip photos" });
    expect(within(dialog).queryByRole("button", { name: "Add photos" })).not.toBeInTheDocument();
  });

  it("goes back to the invitation after the last photo is deleted", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<Panel initialPhotos={[photo(0)]} />);

    await user.click(screen.getByRole("button", { name: "Manage photos" }));
    const dialog = screen.getByRole("dialog", { name: "Trip photos" });
    await user.click(within(dialog).getByRole("button", { name: "Delete photo 1" }));
    await user.click(
      within(within(dialog).getByRole("group", { name: "Delete photo 1?" })).getByRole("button", {
        name: "Delete",
      }),
    );

    await waitFor(() =>
      // The open dialog hides the rest of the page from the accessibility tree.
      expect(
        screen.getByRole("heading", { name: "Add photos from this trip", hidden: true }),
      ).toBeInTheDocument(),
    );
  });
});

describe("TripPhotosPanel page refresh", () => {
  it("refreshes the page when the dialog closes after a change, and not otherwise", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<Panel />);

    await user.click(screen.getByRole("button", { name: "Manage photos" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refresh).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Manage photos" }));
    const dialog = screen.getByRole("dialog", { name: "Trip photos" });
    await user.click(within(dialog).getByRole("button", { name: "Delete photo 2" }));
    await user.click(
      within(within(dialog).getByRole("group", { name: "Delete photo 2?" })).getByRole("button", {
        name: "Delete",
      }),
    );
    await waitFor(() => expect(within(dialog).getByText("2 / 10")).toBeVisible());
    expect(refresh).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
});
