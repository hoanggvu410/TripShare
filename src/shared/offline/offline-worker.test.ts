import { afterEach, describe, expect, it, vi } from "vitest";

import {
  prepareOfflineShell,
  removeOfflineShell,
  serviceWorkerSupported,
} from "@/shared/offline/offline-worker";

/** Giả navigator.serviceWorker; `reply` là phản hồi của worker cho yêu cầu warm-shell. */
function stubServiceWorker(reply: { ok: boolean } | null) {
  const postMessage = vi.fn((_message: unknown, transfer: MessagePort[]) => {
    if (reply) transfer[0].postMessage(reply);
  });
  const unregister = vi.fn(async () => true);
  const register = vi.fn(async () => ({}));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register,
      ready: Promise.resolve({ active: { postMessage } }),
      getRegistrations: async () => [{ unregister }, { unregister }],
    },
  });
  return { postMessage, unregister, register };
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllGlobals();
});

describe("offline worker", () => {
  it("registers the worker and waits for it to cache the offline page", async () => {
    const worker = stubServiceWorker({ ok: true });
    await prepareOfflineShell();
    expect(worker.register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "warm-shell" }, [expect.anything()]);
  });

  it("rejects when the worker says it could not cache the page", async () => {
    stubServiceWorker({ ok: false });
    await expect(prepareOfflineShell()).rejects.toThrow("could not be cached");
  });

  it("rejects when the worker never answers", async () => {
    stubServiceWorker(null);
    await expect(prepareOfflineShell(30)).rejects.toThrow("too long");
  });

  it("rejects without service worker support", async () => {
    expect(serviceWorkerSupported()).toBe(false);
    await expect(prepareOfflineShell()).rejects.toThrow("not supported");
  });

  it("removes only its own caches and unregisters the worker", async () => {
    const worker = stubServiceWorker({ ok: true });
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      keys: async () => ["tripshare-offline-shell-v1", "tripshare-offline-shell-v0", "other"],
      delete: async (name: string) => deleted.push(name),
    });
    await removeOfflineShell();
    expect(deleted).toEqual(["tripshare-offline-shell-v1", "tripshare-offline-shell-v0"]);
    expect(worker.unregister).toHaveBeenCalledTimes(2);
  });
});
