import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PushToggle } from "@/modules/identity/ui/push-toggle";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const KEY =
  "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";

/** Giả lập một trình duyệt có push: service worker, PushManager và Notification. */
function fakePushBrowser(permission: NotificationPermission, subscribed: boolean) {
  const subscription = {
    endpoint: "https://push.example/device-1",
    toJSON: () => ({
      endpoint: "https://push.example/device-1",
      keys: { p256dh: KEY, auth: "tBHItJI5svbpez7KI4CCXg" },
    }),
    unsubscribe: vi.fn(async () => true),
  };
  let current: typeof subscription | null = subscribed ? subscription : null;
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => {
      current = subscription;
      return subscription;
    }),
  };
  const registration = { pushManager };
  vi.stubGlobal("PushManager", class {});
  const requestPermission = vi.fn(async () => "granted" as NotificationPermission);
  vi.stubGlobal("Notification", Object.assign(class {}, { permission, requestPermission }));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn(async () => registration),
    },
  });
  return { pushManager, subscription, requestPermission };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("PushToggle (plan 41 L16)", () => {
  it("says push is not ready while the server has no key", () => {
    render(<PushToggle publicKey={null} />);
    expect(screen.getByText("Notifications are not available yet.")).toBeVisible();
  });

  it("explains what to do on a browser without push", async () => {
    render(<PushToggle publicKey={KEY} />);
    expect(await screen.findByText(/This browser cannot get notifications/)).toBeVisible();
  });

  it("asks permission, subscribes and sends the device to the server in its language", async () => {
    const user = userEvent.setup();
    const browser = fakePushBrowser("default", false);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <LocaleProvider locale="vi">
        <PushToggle publicKey={KEY} />
      </LocaleProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Bật" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đang bật trên thiết bị này."),
    );
    expect(browser.requestPermission).toHaveBeenCalled();
    expect(browser.pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/push/subscriptions",
      expect.objectContaining({ method: "POST" }),
    );
    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    const body = JSON.parse(String(calls[0][1].body));
    expect(body).toMatchObject({ endpoint: "https://push.example/device-1", locale: "vi" });
  });

  it("turns push off: tells the server, then unsubscribes", async () => {
    const user = userEvent.setup();
    const browser = fakePushBrowser("granted", true);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PushToggle publicKey={KEY} />);

    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Off for this device."),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/push/subscriptions",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ endpoint: "https://push.example/device-1" }),
      }),
    );
    expect(browser.subscription.unsubscribe).toHaveBeenCalled();
  });

  it("shows how to unblock when the browser denied notifications", async () => {
    fakePushBrowser("denied", false);
    render(<PushToggle publicKey={KEY} />);
    expect(await screen.findByText(/Notifications are blocked/)).toBeVisible();
  });
});
