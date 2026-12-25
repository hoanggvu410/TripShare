// @vitest-environment node
// Plan 40 K3: /api/v1/notifications, /unread-count and /read. The real session, origin, body and
// rate-limit code runs against a mocked Prisma client; the notification service is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { auth, prisma, listNotifications, countUnreadNotifications, markNotificationsRead } =
  vi.hoisted(() => ({
    auth: vi.fn(),
    prisma: {
      user: { findUnique: vi.fn() },
      $queryRaw: vi.fn(),
      rateLimitBucket: { deleteMany: vi.fn() },
    },
    listNotifications: vi.fn(),
    countUnreadNotifications: vi.fn(),
    markNotificationsRead: vi.fn(),
  }));
vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/shared/db", () => ({ prisma }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
}));
vi.mock("@/modules/identity/server", () => ({
  listNotifications,
  countUnreadNotifications,
  markNotificationsRead,
}));

import { GET as list } from "@/app/api/v1/notifications/route";
import { POST as markRead } from "@/app/api/v1/notifications/read/route";
import { GET as unreadCount } from "@/app/api/v1/notifications/unread-count/route";

const ORIGIN = "https://tripshare.example";

/** Tạo yêu cầu đánh dấu đã đọc. */
function post(body: unknown, origin: string | null = ORIGIN) {
  return new Request(`${ORIGIN}/api/v1/notifications/read`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no bucket cleanup
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.mockResolvedValue({ user: { id: "user-1" } });
  prisma.user.findUnique.mockResolvedValue({ id: "user-1", status: "ACTIVE" });
  prisma.$queryRaw.mockResolvedValue([{ count: 1 }]);
  listNotifications.mockResolvedValue({ items: [], nextCursor: null, unreadCount: 0 });
  countUnreadNotifications.mockResolvedValue(4);
  markNotificationsRead.mockResolvedValue({ unreadCount: 0 });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("notification routes", () => {
  it("needs a session", async () => {
    auth.mockResolvedValue(null);
    expect((await unreadCount()).status).toBe(401);
    expect((await list(new Request(`${ORIGIN}/api/v1/notifications`))).status).toBe(401);
    expect((await markRead(post({ all: true }))).status).toBe(401);
    expect(countUnreadNotifications).not.toHaveBeenCalled();
  });

  it("returns the unread count and the list without caching", async () => {
    const count = await unreadCount();
    expect(count.headers.get("cache-control")).toBe("no-store");
    expect(await count.json()).toEqual({ unreadCount: 4 });

    const page = await list(new Request(`${ORIGIN}/api/v1/notifications?cursor=abc`));
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(listNotifications).toHaveBeenCalledWith("user-1", "abc");
  });

  it("marks read only for a same-origin request with a valid body", async () => {
    expect((await markRead(post({ all: true }, "https://evil.example"))).status).toBe(403);
    expect((await markRead(post({ ids: [] }))).status).toBe(400);
    expect(markNotificationsRead).not.toHaveBeenCalled();

    const response = await markRead(post({ ids: ["n1"] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unreadCount: 0 });
    expect(markNotificationsRead).toHaveBeenCalledWith("user-1", { ids: ["n1"] });
  });
});
