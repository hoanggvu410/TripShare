// TripShare offline shell (plan 40 K4, K-D8). Plain JavaScript, no library.
//
// What it does, and nothing else:
//  1. Keeps ONE page, /offline, and the static assets that page needs, in its own cache. The page
//     reads the trips the person saved from IndexedDB; the worker never sees that data.
//  2. When a page navigation fails because there is no network, answers with that cached page.
//  3. Caches /_next/static/ files (hashed, identical for everybody) on first use.
//
// It never caches an API response or any page that shows someone's data. Bump CACHE when this
// file changes the shape of what it stores; the old cache is deleted when the new worker activates.

const CACHE = "tripshare-offline-shell-v1";
const CACHE_PREFIX = "tripshare-offline-shell";
const SHELL_URL = "/offline";
// The shell lists a few dozen files; a runaway page must not make the worker fetch thousands.
const MAX_SHELL_ASSETS = 120;

/** Mở cache của vỏ trang offline. */
function shellCache() {
  return caches.open(CACHE);
}

/** Lấy đường dẫn /_next/static/ trong một đoạn HTML hoặc CSS. */
function staticAssetUrls(text) {
  const found = new Set();
  // Not preceded by a host or path character, so https://other.test/_next/... is not ours.
  const pattern = /(?<![\w.:/-])\/_next\/static\/[^"'\s)<>\\]+/g;
  for (const match of text.matchAll(pattern)) found.add(match[0].replace(/&amp;/g, "&"));
  // The React payload inside the page lists client chunks without the /_next/ prefix.
  const relative = /(?<=["'])static\/(?:chunks|css|media)\/[^"'\s)<>\\]+/g;
  for (const match of text.matchAll(relative)) found.add("/_next/" + match[0]);
  return [...found];
}

/**
 * Tải một tài nguyên tĩnh vào cache; trả về nội dung nếu là CSS để tìm tiếp font, ảnh.
 * Một tài nguyên lỗi chỉ bị bỏ qua: nó không được làm hỏng cả lần cache.
 */
async function cacheAsset(cache, url) {
  try {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) return null;
    await cache.put(url, response.clone());
    const type = response.headers.get("content-type") || "";
    return type.includes("text/css") ? await response.text() : null;
  } catch {
    return null;
  }
}

/** Tải lại trang /offline cùng các tài nguyên của nó vào cache. */
async function warmShell() {
  const cache = await shellCache();
  const response = await fetch(SHELL_URL, { cache: "reload", credentials: "same-origin" });
  if (!response.ok) throw new Error("offline page " + response.status);
  const html = await response.clone().text();
  await cache.put(SHELL_URL, response);
  const queue = staticAssetUrls(html).slice(0, MAX_SHELL_ASSETS);
  const seen = new Set(queue);
  while (queue.length) {
    const css = await cacheAsset(cache, queue.shift());
    if (!css) continue;
    for (const url of staticAssetUrls(css)) {
      if (seen.size >= MAX_SHELL_ASSETS) break;
      if (!seen.has(url)) {
        seen.add(url);
        queue.push(url);
      }
    }
  }
}

/**
 * Mở trang; mất mạng thì trả trang /offline đã lưu. Mở /offline khi có mạng thì lưu lại bản mới,
 * để trang đã lưu luôn khớp với các file tĩnh mà chính lần mở đó vừa tải (và cache) về.
 */
async function navigate(request) {
  try {
    const response = await fetch(request);
    if (response.ok && new URL(request.url).pathname === SHELL_URL) {
      const cache = await shellCache();
      await cache.put(SHELL_URL, response.clone());
    }
    return response;
  } catch (error) {
    const cache = await shellCache();
    const shell = await cache.match(SHELL_URL, { ignoreSearch: true, ignoreVary: true });
    if (shell) return shell;
    throw error;
  }
}

/** Trả tài nguyên tĩnh từ cache, chưa có thì tải và lưu lại. */
async function staticAsset(request) {
  const cache = await shellCache();
  // File names carry a content hash, so a different ?dpl= query is the same file.
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("install", (event) => {
  // Best effort: a new worker version restores the page its predecessor had cached.
  event.waitUntil(warmShell().catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(staticAsset(request));
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "warm-shell") return;
  const port = event.ports && event.ports[0];
  event.waitUntil(
    warmShell().then(
      () => port && port.postMessage({ ok: true }),
      () => port && port.postMessage({ ok: false }),
    ),
  );
});

// Plan 41 L16: web push. The server sends { title, body, url, tag } (the same sentence as the bell);
// a push without a readable payload still shows a short notice, as browsers require.
/** Đọc nội dung push; lỗi thì dùng thông báo chung. */
function pushPayload(event) {
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data.title === "string" && typeof data.body === "string") return data;
  } catch {
    // fall through
  }
  return { title: "TripShare", body: "", url: "/trips", tag: "tripshare" };
}

self.addEventListener("push", (event) => {
  const data = pushPayload(event);
  // Only same-origin paths are opened on click.
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/trips";
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: typeof data.tag === "string" ? data.tag : undefined,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url },
    }),
  );
});

/** Mở trang của thông báo: dùng lại tab TripShare đang mở nếu có. */
async function openFromNotification(url) {
  const target = new URL(url, self.location.origin).href;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin !== self.location.origin) continue;
    await client.focus();
    if ("navigate" in client) await client.navigate(target);
    return;
  }
  await self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url;
  event.waitUntil(openFromNotification(typeof url === "string" ? url : "/trips"));
});
