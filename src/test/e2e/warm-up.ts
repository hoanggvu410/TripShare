import { readdir } from "node:fs/promises";
import path from "node:path";

// The E2E server is `next dev`, which compiles each page and route handler on its first request.
// On CI one first compile can take longer than an assertion waits (15 s), so a step such as
// "Save expense" fails only because its API was never requested before. Requesting every page
// and route once here, before any test, moves that cost out of the tests.

const appDirectory = path.resolve(process.cwd(), "src/app");

/** Turns an app file path into a URL: route groups vanish, dynamic segments get a placeholder. */
function toUrlPath(file: string): string | null {
  const segments = path.relative(appDirectory, path.dirname(file)).split(path.sep);
  const parts: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === ".") continue;
    // Parallel slots (@modal) and intercepting routes ((.)login) render only inside another page.
    if (segment.startsWith("@") || /^\(\.+\)/.test(segment)) return null;
    if (segment.startsWith("(") && segment.endsWith(")")) continue;
    if (segment.startsWith("_")) return null;
    // Auth.js only accepts its own actions; "session" is a read-only one.
    if (segment === "[...nextauth]") parts.push("session");
    else parts.push(segment.startsWith("[") ? "warm-up" : segment);
  }
  return `/${parts.join("/")}`;
}

async function appUrls(): Promise<string[]> {
  const entries = await readdir(appDirectory, { recursive: true });
  const urls = new Set<string>();
  for (const entry of entries) {
    const base = path.basename(entry);
    if (!/^(page|route)\.tsx?$/.test(base)) continue;
    const url = toUrlPath(path.join(appDirectory, entry));
    if (url) urls.add(url);
  }
  return [...urls].sort();
}

/** Requests every page and API once. Status codes do not matter; only the compile does. */
export async function warmUpServer(baseUrl: string, { concurrency = 4 } = {}) {
  const urls = await appUrls();
  const started = Date.now();
  const failures: string[] = [];
  let next = 0;

  async function worker() {
    while (next < urls.length) {
      const url = urls[next++];
      try {
        // GET compiles the whole route module, POST-only handlers included (they answer 405).
        const response = await fetch(new URL(url, baseUrl), {
          redirect: "manual",
          signal: AbortSignal.timeout(180_000),
        });
        await response.arrayBuffer();
      } catch (error) {
        failures.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`E2E warm-up: requested ${urls.length} pages and routes in ${seconds}s.`);
  if (failures.length) console.warn(`E2E warm-up could not reach:\n  ${failures.join("\n  ")}`);
}
