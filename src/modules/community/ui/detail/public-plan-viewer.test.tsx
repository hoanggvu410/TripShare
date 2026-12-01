import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCommentListDto, PublicPlanDetailDto } from "@/modules/community/domain/dto";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { PublicPlanDetail } from "@/modules/community/ui/detail/public-plan-detail";
import { resetViewerSession, SIGNED_IN_HINT_COOKIE } from "@/modules/identity/ui/viewer";

// Plan 36 G2: the static page holds the signed-out view; the browser loads the viewer's own.

const plan: PublicPlanDetailDto = {
  id: "public-plan-1",
  title: "Four quiet days in Kyoto",
  description: null,
  destination: "Kyoto, Japan",
  durationDays: 1,
  author: { name: "Ari Traveler" },
  publishedAt: "2027-03-03T08:30:00.000Z",
  coverKey: null,
  coverPhoto: null,
  groupSize: null,
  spend: null,
  photos: [],
  engagement: { likeCount: 0, viewCount: 0, commentCount: 1, cloneCount: 0 },
  likedByMe: null,
  snapshot: {
    schemaVersion: 1,
    places: [
      {
        key: "place_1",
        name: "Fushimi Inari Taisha",
        address: null,
        latitude: 34.9671,
        longitude: 135.7727,
        category: null,
      },
    ],
    days: [
      {
        dayIndex: 1,
        notes: null,
        items: [{ placeKey: "place_1", order: 0, startTime: null, notes: null }],
      },
    ],
  },
};

const staticComments: PublicCommentListDto = {
  items: [
    {
      id: "c-old",
      content: "Deleted since the page was built",
      createdAt: "2027-03-04T08:00:00.000Z",
      author: { name: "Someone", deleted: false, avatarSeed: "0123456789abcdef" },
      isMine: false,
      canDelete: false,
    },
  ],
  nextCursor: null,
};

const liveComments: PublicCommentListDto = {
  items: [
    {
      id: "c-mine",
      content: "Loved the gardens",
      createdAt: "2027-03-05T08:00:00.000Z",
      author: { name: "Lan", deleted: false, avatarSeed: "fedcba9876543210" },
      isMine: true,
      canDelete: true,
    },
  ],
  nextCursor: null,
};

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function serve(session: unknown, likedByMe: boolean | null) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/views")) return new Response(null, { status: 204 });
    if (url === "/api/auth/session") return json(session);
    if (url.endsWith("/comments")) {
      // The route decides isMine and canDelete from the session, as the real one does.
      const signedIn = Boolean((session as { user?: unknown }).user);
      return json({
        ...liveComments,
        items: liveComments.items.map((item) => ({
          ...item,
          isMine: signedIn,
          canDelete: signedIn,
        })),
      });
    }
    if (url === "/api/v1/public-plans/public-plan-1") {
      return json({
        ...plan,
        likedByMe,
        engagement: { ...plan.engagement, likeCount: 7, commentCount: 1 },
      });
    }
    throw new Error("unexpected " + url);
  });
}

function renderStatic() {
  render(
    <PublicPlanDetail
      plan={plan}
      isAuthenticated={false}
      comments={staticComments}
      viewer={null}
      resolveViewerInBrowser
    />,
  );
}

beforeEach(() => {
  resetViewerSession();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  document.cookie = SIGNED_IN_HINT_COOKIE + "=; Path=/; Max-Age=0";
});

describe("public plan detail on a static page", () => {
  it("signed-in visitor: their own like, their delete button and the comment form appear", async () => {
    document.cookie = SIGNED_IN_HINT_COOKIE + "=1; Path=/";
    serve({ user: { id: "u1", name: "Lan" } }, true);
    renderStatic();

    const like = await screen.findByRole("button", { name: "Like this itinerary, 7 likes" });
    expect(like).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Loved the gardens")).toBeInTheDocument();
    expect(screen.queryByText("Deleted since the page was built")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete comment" })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("signed-out visitor: fresh counts and comments, still the sign-in links", async () => {
    serve({}, null);
    renderStatic();

    expect(await screen.findByText("Loved the gardens")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Sign in to like this itinerary, 7 likes" }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Delete comment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("session request failing: the page still loads its data and the like button is not stuck (V1 m4)", async () => {
    document.cookie = SIGNED_IN_HINT_COOKIE + "=1; Path=/";
    serve({}, true);
    const served = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/auth/session") throw new TypeError("offline");
      return served(input, init);
    });
    renderStatic();
    const like = await screen.findByRole("button", { name: "Like this itinerary, 7 likes" });
    expect(like.closest("[inert]")).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain("/api/auth/session");
  });

  it("comments request failing: the static list stays and the form is usable (V1 m10)", async () => {
    document.cookie = SIGNED_IN_HINT_COOKIE + "=1; Path=/";
    serve({ user: { id: "u1", name: "Lan" } }, false);
    const served = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith("/comments")) return new Response(null, { status: 500 });
      return served(input, init);
    });
    renderStatic();
    await screen.findByRole("button", { name: "Like this itinerary, 7 likes" });
    const textbox = await screen.findByRole("textbox");
    await waitFor(() => expect(textbox.closest("[inert]")).toBeNull());
    expect(screen.getByText("Deleted since the page was built")).toBeInTheDocument();
  });

  it("without resolveViewerInBrowser it renders the given props and asks for no viewer data", () => {
    render(
      <PublicPlanDetail
        plan={plan}
        isAuthenticated={false}
        comments={staticComments}
        viewer={null}
      />,
    );
    expect(screen.getByText("Deleted since the page was built")).toBeInTheDocument();
    // Only the view count is recorded, as before plan 36.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/v1/public-plans/public-plan-1/views",
    ]);
  });
});
