// @vitest-environment node
// Runs the real public/sw.js against an in-memory `caches` and a scripted `fetch`.
import { readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://app.test";
const CACHE = "tripshare-offline-shell-v1";
const SOURCE = readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");

type Listener = (event: Record<string, unknown>) => void;

/** Khóa cache: đường dẫn kèm query của một URL hoặc request. */
function keyOf(target: string | { url: string }, ignoreSearch = false) {
  const url = new URL(typeof target === "string" ? target : target.url, ORIGIN);
  return ignoreSearch ? url.pathname : `${url.pathname}${url.search}`;
}

/** Tạo `caches` giả có đủ open, keys, delete. */
function createCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const rows = stores.get(name)!;
    return {
      put: async (target: string | { url: string }, response: Response) => {
        rows.set(keyOf(target), response);
      },
      match: async (target: string | { url: string }, options: { ignoreSearch?: boolean } = {}) => {
        const wanted = keyOf(target, options.ignoreSearch);
        for (const [key, response] of rows)
          if ((options.ignoreSearch ? key.split("?")[0] : key) === wanted) return response.clone();
        return undefined;
      },
    };
  };
  return {
    stores,
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
}

/** Nạp sw.js với các thành phần giả; trả về các listener nó đăng ký. */
function loadWorker(routes: Record<string, () => Response | Promise<Response>>) {
  const listeners = new Map<string, Listener>();
  const caches = createCaches();
  const claim = vi.fn(async () => undefined);
  const skipWaiting = vi.fn();
  const requested: string[] = [];
  const fetchStub = vi.fn(async (target: string | { url: string }) => {
    const key = keyOf(target);
    requested.push(key);
    const route = routes[key];
    if (!route) throw new TypeError("network down");
    return route();
  });
  const self = {
    location: { origin: ORIGIN },
    clients: { claim },
    skipWaiting,
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  new Function("self", "caches", "fetch", SOURCE)(self, caches, fetchStub);
  return { listeners, caches, claim, skipWaiting, requested };
}

/** Gửi một sự kiện vào worker và đợi các waitUntil, respondWith. */
async function dispatch(
  worker: ReturnType<typeof loadWorker>,
  type: string,
  event: Record<string, unknown>,
) {
  const pending: Array<Promise<unknown>> = [];
  let response: Promise<Response> | undefined;
  worker.listeners.get(type)!({
    ...event,
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    respondWith: (promise: Promise<Response>) => {
      response = promise;
    },
  });
  await Promise.all(pending);
  return { response, intercepted: response !== undefined };
}

const html = (body: string) => () =>
  new Response(body, { headers: { "content-type": "text/html" } });
const css = (body: string) => () => new Response(body, { headers: { "content-type": "text/css" } });
const file = (body: string) => () => new Response(body, { headers: { "content-type": "text/js" } });

const SHELL_HTML = `<html><head>
  <link rel="stylesheet" href="/_next/static/chunks/app.css?dpl=1&amp;v=2">
  <script src="/_next/static/chunks/main.js" async></script></head>
  <body><script>self.__next_f.push(["/_next/static/chunks/page.js"])</script>
  <script>self.__next_f.push([1,"I[1,[\\"static/chunks/flight.js\\"],\\"default\\"]"])</script>
  <script src="https://cdn.other.test/_next/static/chunks/foreign.js"></script></body></html>`;

let routes: Record<string, () => Response | Promise<Response>>;
beforeEach(() => {
  routes = {
    "/offline": html(SHELL_HTML),
    "/_next/static/chunks/app.css?dpl=1&v=2": css(
      "@font-face{src:url(/_next/static/media/font.woff2)}",
    ),
    "/_next/static/chunks/main.js": file("main"),
    "/_next/static/chunks/page.js": file("page"),
    "/_next/static/chunks/flight.js": file("flight"),
    "/_next/static/media/font.woff2": file("font"),
  };
});

describe("service worker", () => {
  it("caches the /offline page and every static file it needs when asked", async () => {
    const worker = loadWorker(routes);
    const reply = vi.fn();
    await dispatch(worker, "message", {
      data: { type: "warm-shell" },
      ports: [{ postMessage: reply }],
    });
    expect(reply).toHaveBeenCalledWith({ ok: true });
    const cached = [...worker.caches.stores.get(CACHE)!.keys()].sort();
    expect(cached).toEqual([
      "/_next/static/chunks/app.css?dpl=1&v=2",
      "/_next/static/chunks/flight.js",
      "/_next/static/chunks/main.js",
      "/_next/static/chunks/page.js",
      "/_next/static/media/font.woff2",
      "/offline",
    ]);
    // A script from another origin is never fetched.
    expect(worker.requested.some((key) => key.includes("foreign"))).toBe(false);
  });

  it("skips a static file that fails instead of giving up on the page", async () => {
    delete routes["/_next/static/chunks/page.js"];
    const worker = loadWorker(routes);
    const reply = vi.fn();
    await dispatch(worker, "message", {
      data: { type: "warm-shell" },
      ports: [{ postMessage: reply }],
    });
    expect(reply).toHaveBeenCalledWith({ ok: true });
    const cached = worker.caches.stores.get(CACHE)!;
    expect(cached.has("/offline")).toBe(true);
    expect(cached.has("/_next/static/chunks/main.js")).toBe(true);
    expect(cached.has("/_next/static/chunks/page.js")).toBe(false);
  });

  it("answers { ok: false } when the page cannot be fetched, and ignores other messages", async () => {
    delete routes["/offline"];
    const worker = loadWorker(routes);
    const reply = vi.fn();
    await dispatch(worker, "message", {
      data: { type: "warm-shell" },
      ports: [{ postMessage: reply }],
    });
    expect(reply).toHaveBeenCalledWith({ ok: false });
    const other = vi.fn();
    await dispatch(worker, "message", {
      data: { type: "something" },
      ports: [{ postMessage: other }],
    });
    expect(other).not.toHaveBeenCalled();
  });

  it("serves the cached /offline page when a navigation has no network", async () => {
    const worker = loadWorker(routes);
    await dispatch(worker, "message", { data: { type: "warm-shell" }, ports: [] });
    delete routes["/offline"];
    delete routes["/trips"];
    const { response, intercepted } = await dispatch(worker, "fetch", {
      request: { method: "GET", url: `${ORIGIN}/trips/abc/plan?x=1`, mode: "navigate" },
    });
    expect(intercepted).toBe(true);
    expect(await (await response!).text()).toBe(SHELL_HTML);
  });

  it("lets a navigation through when the network works, and fails when nothing is cached", async () => {
    const worker = loadWorker({ ...routes, "/trips": html("trips page") });
    const online = await dispatch(worker, "fetch", {
      request: { method: "GET", url: `${ORIGIN}/trips`, mode: "navigate" },
    });
    expect(await (await online.response!).text()).toBe("trips page");
    const offline = await dispatch(worker, "fetch", {
      request: { method: "GET", url: `${ORIGIN}/trips/x`, mode: "navigate" },
    });
    await expect(offline.response!).rejects.toThrow("network down");
  });

  it("keeps the newest /offline page each time it opens with a network", async () => {
    const worker = loadWorker(routes);
    await dispatch(worker, "message", { data: { type: "warm-shell" }, ports: [] });
    routes["/offline"] = html("<html>rebuilt page</html>");
    const online = await dispatch(worker, "fetch", {
      request: { method: "GET", url: `${ORIGIN}/offline`, mode: "navigate" },
    });
    expect(await (await online.response!).text()).toBe("<html>rebuilt page</html>");
    delete routes["/offline"];
    const offline = await dispatch(worker, "fetch", {
      request: { method: "GET", url: `${ORIGIN}/trips`, mode: "navigate" },
    });
    expect(await (await offline.response!).text()).toBe("<html>rebuilt page</html>");
  });

  it("serves /_next/static files from the cache and stores them on first use", async () => {
    const worker = loadWorker(routes);
    const request = {
      method: "GET",
      url: `${ORIGIN}/_next/static/chunks/main.js`,
      mode: "no-cors",
    };
    const first = await dispatch(worker, "fetch", { request });
    expect(await (await first.response!).text()).toBe("main");
    delete routes["/_next/static/chunks/main.js"];
    const second = await dispatch(worker, "fetch", { request });
    expect(await (await second.response!).text()).toBe("main");
    // The same hashed file asked for with a different ?dpl= query is still a hit.
    const versioned = await dispatch(worker, "fetch", {
      request: { ...request, url: `${request.url}?dpl=dpl_abc` },
    });
    expect(await (await versioned.response!).text()).toBe("main");
  });

  it("never touches API calls, other methods or other origins", async () => {
    const worker = loadWorker(routes);
    for (const request of [
      { method: "GET", url: `${ORIGIN}/api/v1/trips`, mode: "cors" },
      { method: "POST", url: `${ORIGIN}/_next/static/chunks/main.js`, mode: "cors" },
      { method: "GET", url: "https://other.test/_next/static/chunks/main.js", mode: "no-cors" },
      { method: "POST", url: `${ORIGIN}/trips`, mode: "navigate" },
    ]) {
      expect((await dispatch(worker, "fetch", { request })).intercepted).toBe(false);
    }
  });

  it("drops older caches of its own on activate and keeps everything else", async () => {
    const worker = loadWorker(routes);
    await worker.caches.open("tripshare-offline-shell-v0");
    await worker.caches.open(CACHE);
    await worker.caches.open("someone-else");
    await dispatch(worker, "activate", {});
    expect([...worker.caches.stores.keys()].sort()).toEqual(["someone-else", CACHE]);
    expect(worker.claim).toHaveBeenCalled();
  });

  it("warms the page when a new version installs, and takes over at once", async () => {
    const worker = loadWorker(routes);
    await dispatch(worker, "install", {});
    expect(worker.skipWaiting).toHaveBeenCalled();
    expect(worker.caches.stores.get(CACHE)!.has("/offline")).toBe(true);
  });
});
