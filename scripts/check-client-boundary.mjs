// Fails when a "use client" file can reach server-only code through static runtime imports.
// Follows "@/..." and relative imports (type-only imports are skipped) and reports the first
// chain into a file that imports "server-only", the Prisma client or a node: builtin.
// Usage: node scripts/check-client-boundary.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");

/** Đổi đường dẫn import (bí danh hoặc tương đối) thành file thật trên đĩa. */
function resolveImport(from, specifier) {
  let base;
  if (specifier.startsWith("@/")) base = path.join(src, specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.join(path.dirname(from), specifier);
  else return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const importPattern =
  /^\s*(import|export)\s+(type\s+)?([\s\S]*?)\s*from\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm;
const edges = new Map();
const violations = new Map();

/** Đọc một file, ghi lại các import của nó và lý do file chỉ được chạy ở server. */
function scan(file) {
  if (edges.has(file)) return;
  const text = readFileSync(file, "utf8");
  const next = [];
  const reasons = [];
  if (/["']server-only["']/.test(text)) reasons.push("server-only");
  for (const match of text.matchAll(importPattern)) {
    if (match[2]) continue;
    const clause = (match[3] ?? "").trim();
    const names = clause.replace(/[{}\s]/g, "").split(",");
    if (/^\{[^}]*\}$/.test(clause) && names.every((name) => !name || name.startsWith("type")))
      continue;
    const specifier = match[4] ?? match[5];
    if (specifier.startsWith("node:") || specifier === "@/generated/prisma/client")
      reasons.push(specifier);
    const resolved = resolveImport(file, specifier);
    if (resolved) next.push(resolved);
  }
  edges.set(file, next);
  violations.set(file, reasons);
}

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "generated") walk(full);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
})(src);

const clientEntries = files.filter((file) =>
  /^\s*["']use client["']/.test(readFileSync(file, "utf8")),
);
/** Đổi đường dẫn tuyệt đối thành đường dẫn tương đối từ gốc dự án. */
const relative = (file) => path.relative(root, file).replaceAll("\\", "/");
const reported = new Set();

for (const entry of clientEntries) {
  const parent = new Map([[entry, null]]);
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    scan(file);
    if (violations.get(file).length) {
      if (!reported.has(file)) {
        reported.add(file);
        const chain = [];
        for (let node = file; node; node = parent.get(node)) chain.unshift(relative(node));
        console.error(`[${violations.get(file).join(", ")}] ${chain.join(" -> ")}`);
      }
      continue;
    }
    for (const dependency of edges.get(file)) {
      if (!parent.has(dependency)) {
        parent.set(dependency, file);
        queue.push(dependency);
      }
    }
  }
}

console.log(`checked ${clientEntries.length} client entry files, ${reported.size} server leak(s)`);
process.exit(reported.size ? 1 : 0);
