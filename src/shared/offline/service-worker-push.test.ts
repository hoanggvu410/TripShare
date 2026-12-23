// @vitest-environment node
// Plan 41 L16: the push and notificationclick handlers of the real public/sw.js.
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

const ORIGIN = "https://app.test";
const SOURCE = readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");

type Listener = (event: Record<string, unknown>) => void;

/** Nạp sw.js với registration và clients giả. */
function loadWorker(windows: Array<{ url: string }> = []) {
  const listeners = new Map<string, Listener>();
  const showNotification = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => null);
  const clientsList = windows.map((window) => ({
    ...window,
    focus: vi.fn(async () => undefined),
    navigate: vi.fn(async () => undefined),
  }));
  const self = {
    location: { origin: ORIGIN },
    registration: { showNotification },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => clientsList), openWindow },
    skipWaiting: vi.fn(),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  new Function("self", "caches", "fetch", SOURCE)(self, {}, vi.fn());
  return { listeners, showNotification, openWindow, clientsList };
}

/** Gửi một sự kiện vào worker và đợi waitUntil. */
async function dispatch(listener: Listener | undefined, event: Record<string, unknown>) {
  const pending: Array<Promise<unknown>> = [];
  listener?.({ ...event, waitUntil: (promise: Promise<unknown>) => pending.push(promise) });
  await Promise.all(pending);
}

describe("service worker push (plan 41 L16)", () => {
  it("shows the pushed sentence with its tag and keeps the path to open", async () => {
    const worker = loadWorker();
    await dispatch(worker.listeners.get("push"), {
      data: {
        json: () => ({
          title: "Đà Lạt",
          body: "Mai added “Lẩu gà” in Đà Lạt. Your share: 120,000 ₫.",
          url: "/trips/t1/expenses",
          tag: "tripshare-n1",
        }),
      },
    });
    expect(worker.showNotification).toHaveBeenCalledWith("Đà Lạt", {
      body: "Mai added “Lẩu gà” in Đà Lạt. Your share: 120,000 ₫.",
      tag: "tripshare-n1",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: "/trips/t1/expenses" },
    });
  });

  it("never opens another site and still shows a notice for an unreadable push", async () => {
    const worker = loadWorker();
    await dispatch(worker.listeners.get("push"), {
      data: { json: () => ({ title: "x", body: "y", url: "https://evil.test/" }) },
    });
    expect(worker.showNotification).toHaveBeenLastCalledWith(
      "x",
      expect.objectContaining({ data: { url: "/trips" } }),
    );
    await dispatch(worker.listeners.get("push"), {
      data: {
        json: () => {
          throw new Error("bad");
        },
      },
    });
    expect(worker.showNotification).toHaveBeenLastCalledWith(
      "TripShare",
      expect.objectContaining({ body: "", data: { url: "/trips" } }),
    );
  });

  it("focuses an open TripShare tab on click, else opens a new window", async () => {
    const open = loadWorker([{ url: "https://other.test/" }, { url: `${ORIGIN}/discover` }]);
    const close = vi.fn();
    await dispatch(open.listeners.get("notificationclick"), {
      notification: { close, data: { url: "/trips/t1/expenses" } },
    });
    expect(close).toHaveBeenCalled();
    expect(open.clientsList[1].focus).toHaveBeenCalled();
    expect(open.clientsList[1].navigate).toHaveBeenCalledWith(`${ORIGIN}/trips/t1/expenses`);
    expect(open.clientsList[0].focus).not.toHaveBeenCalled();
    expect(open.openWindow).not.toHaveBeenCalled();

    const none = loadWorker();
    await dispatch(none.listeners.get("notificationclick"), {
      notification: { close: vi.fn(), data: { url: "/plans/p1#comments-heading" } },
    });
    expect(none.openWindow).toHaveBeenCalledWith(`${ORIGIN}/plans/p1#comments-heading`);
  });
});
