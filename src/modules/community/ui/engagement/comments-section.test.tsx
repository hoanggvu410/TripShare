import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCommentDto } from "@/modules/community/domain/dto";
import { CommentsSection } from "@/modules/community/ui/engagement/comments-section";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function comment(overrides: Partial<PublicCommentDto> & { id: string }): PublicCommentDto {
  return {
    content: `Comment ${overrides.id}`,
    createdAt: "2026-11-03T10:00:00.000Z",
    author: { name: "Lan", deleted: false, avatarSeed: "abcdef0123456789" },
    isMine: false,
    canDelete: false,
    ...overrides,
  };
}

const signIn = "/login?callbackUrl=%2Fplans%2Fplan-1";

function renderSection(overrides: Partial<React.ComponentProps<typeof CommentsSection>> = {}) {
  return render(
    <CommentsSection
      publicPlanId="plan-1"
      initialPage={{ items: [], nextCursor: null }}
      initialCount={0}
      viewer={{ name: "Minh" }}
      signInHref={signIn}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  toastError.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CommentsSection", () => {
  it("shows the empty state", () => {
    renderSection();
    expect(screen.getByRole("heading", { name: /Comments/ })).toHaveTextContent("(0)");
    expect(screen.getByText("No comments yet. Share a tip for other travelers.")).toBeVisible();
  });

  it("gives guests a sign-in link and no form", () => {
    renderSection({ viewer: null });
    expect(screen.getByRole("link", { name: "Sign in to comment" })).toHaveAttribute(
      "href",
      signIn,
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("renders comments with a distinct style for deleted users and delete buttons only when allowed", () => {
    renderSection({
      initialPage: {
        items: [
          comment({ id: "1", isMine: true, canDelete: true }),
          comment({
            id: "2",
            author: { name: "Deleted user", deleted: true, avatarSeed: "0000000000000000" },
          }),
        ],
        nextCursor: null,
      },
      initialCount: 2,
    });

    const list = screen.getByRole("list", { name: "Comments" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Deleted user", { selector: "p" })).toHaveClass("italic");
    expect(within(list).getAllByRole("button", { name: "Delete comment" })).toHaveLength(1);
  });

  it("shows the public-comment notice and a live character counter", async () => {
    renderSection();
    expect(
      screen.getByText("Comments are public. Don't share personal information."),
    ).toBeVisible();
    expect(screen.getByText("0/1000")).toBeVisible();

    await userEvent.type(screen.getByRole("textbox", { name: "Add a comment" }), "Hi");
    expect(screen.getByText("2/1000")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toHaveAttribute(
      "maxlength",
      "1000",
    );
  });

  it("disables posting while the text is blank", async () => {
    renderSection();
    const post = screen.getByRole("button", { name: "Post comment" });
    expect(post).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "   ");
    expect(post).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "ok");
    expect(post).toBeEnabled();
  });

  it("posts a comment to the top, clears the box and counts it", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        comment({ id: "new", content: "Great food stops!", isMine: true, canDelete: true }),
        201,
      ),
    );
    renderSection({
      initialPage: { items: [comment({ id: "old" })], nextCursor: null },
      initialCount: 1,
    });

    await userEvent.type(screen.getByRole("textbox"), "Great food stops!");
    await userEvent.click(screen.getByRole("button", { name: "Post comment" }));

    const items = await screen.findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Great food stops!");
    expect(items[1]).toHaveTextContent("Comment old");
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByRole("heading", { name: /Comments/ })).toHaveTextContent("(2)");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan-1/comments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Great food stops!" }),
    });
  });

  it("keeps the text and explains a rate limit or a server error", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: "RATE_LIMITED" } }, 429));
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: "Boom." } }, 500));
    renderSection();

    await userEvent.type(screen.getByRole("textbox"), "Hello");
    await userEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You're commenting too fast. Try again later.",
    );
    expect(screen.getByRole("textbox")).toHaveValue("Hello");

    await userEvent.click(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Boom."));
    expect(screen.getByRole("textbox")).toHaveValue("Hello");
  });

  it("deletes after confirmation and counts it down", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    renderSection({
      initialPage: {
        items: [comment({ id: "mine", canDelete: true, isMine: true })],
        nextCursor: null,
      },
      initialCount: 1,
    });

    await userEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this comment?" });
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByText("Comment mine")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: /Comments/ })).toHaveTextContent("(0)");
    // The Delete button is gone with its comment; focus moves to the heading, not to <body>.
    await waitFor(() => expect(screen.getByRole("heading", { name: /Comments/ })).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan-1/comments/mine", {
      method: "DELETE",
    });
  });

  it("keeps the comment when deleting is cancelled or fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: "Forbidden." } }, 403));
    renderSection({
      initialPage: { items: [comment({ id: "mine", canDelete: true })], nextCursor: null },
      initialCount: 1,
    });

    await userEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }),
    );
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Forbidden."));
    expect(screen.getByText("Comment mine")).toBeVisible();
  });

  it("loads older comments at the end of the list, and retries after an error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ items: [comment({ id: "older" })], nextCursor: null }),
    );
    renderSection({
      initialPage: { items: [comment({ id: "newer" })], nextCursor: "cursor/1" },
      initialCount: 2,
    });

    await userEvent.click(screen.getByRole("button", { name: "Load more comments" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load more comments.");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("Comment older")).toBeVisible());
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Comment newer");
    expect(items[1]).toHaveTextContent("Comment older");
    expect(screen.queryByRole("button", { name: /Load more|Try again/ })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/public-plans/plan-1/comments?cursor=cursor%2F1",
    );
  });
});
