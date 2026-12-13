import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NotificationDto } from "@/modules/identity/domain/notification";
import {
  NotificationBell,
  resetNotificationBellForTests,
} from "@/modules/identity/ui/notification-bell";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

/** Tạo phản hồi giả của fetch. */
function apiResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

const joined: NotificationDto = {
  id: "n1",
  type: "MEMBER_JOINED",
  tripId: "t1",
  tripName: "Hà Giang",
  actorName: "An",
  data: {},
  read: false,
  createdAt: "2026-12-14T08:00:00.000Z",
};
const commented: NotificationDto = {
  id: "n2",
  type: "PUBLIC_PLAN_COMMENTED",
  tripId: null,
  tripName: null,
  actorName: "Bình",
  data: { publicPlanId: "p1", planTitle: "Sa Pa" },
  read: true,
  createdAt: "2026-12-13T08:00:00.000Z",
};

/** Giả lập API thông báo; ghi lại các lần gọi. */
function stubApi(options: { unread?: number; items?: NotificationDto[]; countStatus?: number }) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/v1/notifications/unread-count")
      return apiResponse(options.countStatus ?? 200, { unreadCount: options.unread ?? 0 });
    if (url === "/api/v1/notifications")
      return apiResponse(200, {
        items: options.items ?? [],
        nextCursor: null,
        unreadCount: options.unread ?? 0,
      });
    if (url === "/api/v1/notifications/read" && init?.method === "POST")
      return apiResponse(200, { unreadCount: 0 });
    return apiResponse(404, {});
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => resetNotificationBellForTests());
afterEach(() => vi.unstubAllGlobals());

describe("NotificationBell", () => {
  it("shows the unread count from one shared request for both navbar bells", async () => {
    const fetchMock = stubApi({ unread: 3 });
    render(
      <>
        <NotificationBell />
        <NotificationBell />
      </>,
    );
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Notifications, 3 unread" })).toHaveLength(2),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lists notifications with links and marks one read when it is opened", async () => {
    const fetchMock = stubApi({ unread: 1, items: [joined, commented] });
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    const dialog = screen.getByRole("dialog", { name: "Notifications" });
    const link = await within(dialog).findByRole("link", { name: /An joined Hà Giang/ });
    expect(link).toHaveAttribute("href", "/trips/t1/members");
    expect(link).toHaveTextContent("Unread:");
    expect(within(dialog).getByRole("link", { name: /Bình commented/ })).toHaveAttribute(
      "href",
      "/plans/p1#comments-heading",
    );
    await user.click(link);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/read",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ ids: ["n1"] }) }),
    );
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("marks everything read", async () => {
    const fetchMock = stubApi({ unread: 1, items: [joined] });
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    await user.click(await screen.findByRole("button", { name: "Mark all as read" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/read",
      expect.objectContaining({ body: JSON.stringify({ all: true }) }),
    );
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
  });

  it("says when there is nothing yet, in Vietnamese too", async () => {
    stubApi({ unread: 0 });
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <NotificationBell />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Thông báo" }));
    expect(await screen.findByText("Chưa có thông báo nào.")).toBeInTheDocument();
  });

  it("disappears when the session has ended", async () => {
    stubApi({ countStatus: 401 });
    render(<NotificationBell />);
    await waitFor(() => expect(screen.queryByRole("button")).not.toBeInTheDocument());
  });

  it("asks again when the tab comes back, never on a timer", async () => {
    const fetchMock = stubApi({ unread: 0 });
    render(<NotificationBell />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
