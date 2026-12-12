import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LikeButton } from "@/modules/community/ui/engagement/like-button";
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

const props = {
  publicPlanId: "plan/1",
  initialLiked: false as boolean | null,
  initialCount: 3,
  signInHref: "/login?callbackUrl=%2Fplans%2Fplan%2F1",
};

beforeEach(() => {
  fetchMock.mockReset();
  toastError.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LikeButton", () => {
  it("links signed-out viewers to sign-in", () => {
    render(<LikeButton {...props} initialLiked={null} />);

    const link = screen.getByRole("link", { name: "Sign in to like this itinerary, 3 likes" });
    expect(link).toHaveAttribute("href", props.signInHref);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("likes optimistically, then takes the count from the server", async () => {
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((done) => (resolve = done)));
    render(<LikeButton {...props} />);

    const button = screen.getByRole("button", { name: "Like this itinerary, 3 likes" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);

    // Optimistic state while the request is still pending.
    expect(screen.getByRole("button", { name: "Like this itinerary, 4 likes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    resolve(jsonResponse({ liked: true, likeCount: 9 }));
    expect(
      await screen.findByRole("button", { name: "Like this itinerary, 9 likes" }),
    ).toBeVisible();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan%2F1/like", {
      method: "PUT",
      keepalive: true,
    });
  });

  it("unlikes with DELETE", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ liked: false, likeCount: 2 }));
    render(<LikeButton {...props} initialLiked />);

    await userEvent.click(screen.getByRole("button", { name: "Like this itinerary, 3 likes" }));

    expect(
      await screen.findByRole("button", { name: "Like this itinerary, 2 likes" }),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan%2F1/like", {
      method: "DELETE",
      keepalive: true,
    });
  });

  it("rolls back and shows a toast when the request fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: "Nope." } }, 500));
    render(<LikeButton {...props} />);

    await userEvent.click(screen.getByRole("button", { name: "Like this itinerary, 3 likes" }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Nope."));
    expect(screen.getByRole("button", { name: "Like this itinerary, 3 likes" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("explains a rate limit and rolls back after a network error", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: "RATE_LIMITED" } }, 429));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<LikeButton {...props} />);

    await userEvent.click(screen.getByRole("button", { name: /Like this itinerary/ }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("You're doing that too fast. Try again in a minute."),
    );
    await userEvent.click(screen.getByRole("button", { name: /Like this itinerary/ }));
    await waitFor(() =>
      expect(toastError).toHaveBeenLastCalledWith("Couldn't update your like. Try again."),
    );
    expect(screen.getByRole("button", { name: "Like this itinerary, 3 likes" })).toBeVisible();
  });

  it("sends one request when clicked twice while pending", async () => {
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((done) => (resolve = done)));
    render(<LikeButton {...props} />);

    const button = screen.getByRole("button", { name: /Like this itinerary/ });
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: /this itinerary/ }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolve(jsonResponse({ liked: true, likeCount: 4 }));
    await screen.findByRole("button", { name: "Like this itinerary, 4 likes" });
  });

  it("shows a compact count for large numbers", () => {
    render(<LikeButton {...props} initialCount={1250} />);
    expect(screen.getByRole("button", { name: /1250 likes/ })).toHaveTextContent("1.3K");
  });
});

describe("LikeButton in Vietnamese (Wave J)", () => {
  it("names the sign-in link and the toggle in Vietnamese", () => {
    const { container, unmount } = render(
      <LocaleProvider locale="vi">
        <LikeButton {...props} initialLiked={null} />
      </LocaleProvider>,
    );
    expect(
      screen.getByRole("link", { name: "Đăng nhập để thích lịch trình này, 3 lượt thích" }),
    ).toHaveTextContent("Thích3");
    expect(findEnglishLeft(container, [engagementMessages])).toEqual([]);
    unmount();

    render(
      <LocaleProvider locale="vi">
        <LikeButton {...props} initialLiked initialCount={1200} />
      </LocaleProvider>,
    );
    const button = screen.getByRole("button", { name: "Thích lịch trình này, 1200 lượt thích" });
    expect(button).toHaveTextContent(/^Đã thích1,2\sN$/);
  });

  it("shows a Vietnamese toast for a rate limit", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "RATE_LIMITED", message: "Slow down." } }, 429),
    );
    render(
      <LocaleProvider locale="vi">
        <LikeButton {...props} />
      </LocaleProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Thích lịch trình này/ }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Bạn thao tác quá nhanh. Thử lại sau một phút."),
    );
  });
});
