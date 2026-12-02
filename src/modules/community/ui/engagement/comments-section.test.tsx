import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCommentDto } from "@/modules/community/domain/dto";
import { CommentsSection } from "@/modules/community/ui/engagement/comments-section";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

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

describe("CommentsSection in Vietnamese (Wave J)", () => {
  it("translates the form, the list, the delete dialog and API errors", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "ACCOUNT_DISABLED", message: "Account is disabled." } }, 403),
    );
    const { container } = render(
      <LocaleProvider locale="vi">
        <CommentsSection
          publicPlanId="plan-1"
          initialPage={{ items: [comment({ id: "c1", canDelete: true })], nextCursor: "next" }}
          initialCount={1}
          viewer={{ name: "Minh" }}
          signInHref={signIn}
        />
      </LocaleProvider>,
    );

    expect(screen.getByRole("heading", { name: "Bình luận (1)" })).toBeVisible();
    expect(screen.getByPlaceholderText("Chia sẻ một mẹo cho người đi sau")).toBeVisible();
    expect(screen.getByRole("list", { name: "Bình luận" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Xem thêm bình luận" })).toBeVisible();
    await user.type(screen.getByLabelText("Viết bình luận"), "Ngon");
    await user.click(screen.getByRole("button", { name: "Gửi bình luận" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tài khoản này đã bị khóa.");
    expect(findEnglishLeft(container, [engagementMessages], ["Account is disabled."])).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Xóa bình luận" }));
    const dialog = screen.getByRole("dialog", { name: "Xóa bình luận này?" });
    expect(within(dialog).getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Xóa" })).toBeVisible();
  });

  it("translates the signed-out prompt and the empty state", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <CommentsSection
          publicPlanId="plan-1"
          initialPage={{ items: [], nextCursor: null }}
          initialCount={0}
          viewer={null}
          signInHref={signIn}
        />
      </LocaleProvider>,
    );
    expect(screen.getByRole("link", { name: "Đăng nhập để bình luận" })).toHaveAttribute(
      "href",
      signIn,
    );
    expect(screen.getByText(/Chưa có bình luận nào/)).toBeVisible();
    expect(findEnglishLeft(container, [engagementMessages])).toEqual([]);
  });
});
