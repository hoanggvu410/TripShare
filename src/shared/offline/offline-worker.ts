// Plan 40 K4: registers /sw.js, asks it to cache the /offline page, and removes both again.
// Browser only. The worker caches nothing but that page and its static assets (never an API
// response or a page with someone's data), so signing out only has to drop the shell and the
// IndexedDB copies.

export const SERVICE_WORKER_URL = "/sw.js";
/** Cache names start with this; the worker's own name carries a version after it. */
export const SHELL_CACHE_PREFIX = "tripshare-offline-shell";

/** Kiểm tra trình duyệt có service worker. */
export function serviceWorkerSupported(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator;
}

/** Đăng ký service worker và đợi nó sẵn sàng. */
async function activeWorker(): Promise<ServiceWorker> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  const worker = registration.active;
  if (!worker) throw new Error("The offline worker is not active.");
  return worker;
}

/**
 * Registers the worker (once) and waits until it has cached the /offline page and its assets.
 * Rejects when the worker cannot be reached, answers "not ok", or takes longer than `timeoutMs`.
 */
/** Chuẩn bị trang /offline để mở được khi mất mạng. */
export async function prepareOfflineShell(timeoutMs = 25_000): Promise<void> {
  if (!serviceWorkerSupported()) throw new Error("Service workers are not supported.");
  const worker = await activeWorker();
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error("The offline page took too long.")), timeoutMs);
    channel.port1.onmessage = (event: MessageEvent<{ ok?: boolean }>) => {
      clearTimeout(timer);
      if (event.data?.ok) resolve();
      else reject(new Error("The offline page could not be cached."));
    };
    worker.postMessage({ type: "warm-shell" }, [channel.port2]);
  });
}

/** Xóa cache của trang offline và gỡ đăng ký service worker. */
export async function removeOfflineShell(): Promise<void> {
  if (typeof caches !== "undefined") {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(SHELL_CACHE_PREFIX))
        .map((name) => caches.delete(name)),
    );
  }
  if (serviceWorkerSupported()) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  }
}
