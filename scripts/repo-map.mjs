// Generates docs/agents/REPO-MAP.md: a compact navigation index of src/, prisma/ and docs/ so an
// agent can find the file to open without searching the tree. It reads source only (no type
// checking) with the TypeScript parser already in devDependencies.
//
//   node scripts/repo-map.mjs            write docs/agents/REPO-MAP.md
//   node scripts/repo-map.mjs --check    list src/prisma files changed since the map's commit
//                                        (exit 1 when any changed; use it before trusting the map)
//
// The map is for navigation only: open the file you are about to edit.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const outFile = path.join(root, "docs/agents/REPO-MAP.md");
const MODULES = ["collaboration", "identity", "trips", "expenses", "planning", "community"];
const MAX_VALUES = 5;

/** Chạy một lệnh git và trả về kết quả. */
function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

/** Đổi đường dẫn Windows sang dấu gạch chéo xuôi. */
function posix(p) {
  return p.split(path.sep).join("/");
}

/** Duyệt đệ quy một thư mục và trả về danh sách file. */
function walk(dir) {
  if (!existsSync(dir)) return [];
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "generated") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walk(full));
    else result.push(full);
  }
  return result.sort();
}

/** Kiểm tra file có phải mã nguồn (không phải file test). */
const isSource = (file) => /\.(ts|tsx)$/.test(file) && !/\.test\.(ts|tsx)$/.test(file);

/** Exported value names (functions, consts, classes), type count and `export *` targets. */
/** Lấy tên các hàm, biến, kiểu mà một file export. */
function exportsOf(file) {
  const text = readFileSync(file, "utf8");
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, kind);
  const values = [];
  const reexports = [];
  let types = 0;
  for (const statement of source.statements) {
    const exported = ts.canHaveModifiers(statement)
      ? ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      : false;
    if (ts.isExportDeclaration(statement)) {
      const target = statement.moduleSpecifier?.text;
      if (!statement.exportClause && target) reexports.push(target.replace(/^\.\/server\//, ""));
      else if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          (statement.isTypeOnly || element.isTypeOnly
            ? () => (types += 1)
            : () => values.push(element.name.text))();
        }
      }
      continue;
    }
    if (ts.isExportAssignment(statement)) {
      values.push("default");
      continue;
    }
    if (!exported) continue;
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
      values.push(statement.name?.text ?? "default");
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) values.push(declaration.name.text);
      }
    } else if (ts.isEnumDeclaration(statement)) {
      values.push(statement.name.text);
    } else if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      types += 1;
    }
  }
  return { values, types, reexports };
}

/** Tạo một dòng mô tả file và những gì nó export cho bản đồ repo. */
function describe(file, relativeTo) {
  const { values, types, reexports } = exportsOf(file);
  const name = posix(path.relative(relativeTo, file)).replace(/\.(ts|tsx)$/, "");
  const shown = values.slice(0, MAX_VALUES);
  const more = values.length - shown.length;
  const parts = [...shown];
  if (more > 0) parts.push(`+${more}`);
  if (types > 0 && values.length === 0) parts.push(`${types} types`);
  if (reexports.length) parts.push(`re-exports ${reexports.join(" ")}`);
  return parts.length ? `${name}: ${parts.join(", ")}` : name;
}

/** Tính dung lượng file theo KB. */
function sizeKb(file) {
  return Math.round(statSync(file).size / 1024);
}

const lines = [];
/** Thêm một dòng vào nội dung bản đồ repo. */
const out = (line = "") => lines.push(line);

/** Viết phần bản đồ cho một module. */
function moduleSection(moduleName) {
  const base = path.join(root, "src/modules", moduleName);
  out(`### ${moduleName}`);
  for (const layer of ["domain", "server"]) {
    const files = walk(path.join(base, layer)).filter(isSource);
    if (files.length)
      out(`- ${layer}/: ${files.map((f) => describe(f, path.join(base, layer))).join(" | ")}`);
  }
  const ui = walk(path.join(base, "ui")).filter(isSource);
  if (ui.length) {
    const byDir = new Map();
    for (const file of ui) {
      const dir = posix(path.relative(path.join(base, "ui"), path.dirname(file))) || ".";
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push(path.basename(file).replace(/\.(ts|tsx)$/, ""));
    }
    out(
      `- ui/: ${[...byDir]
        .map(([dir, names]) => `${dir === "." ? "" : `${dir}/`}{${names.join(", ")}}`)
        .join(" | ")}`,
    );
  }
  for (const barrel of ["server.ts", "session.ts"]) {
    const file = path.join(base, barrel);
    if (existsSync(file)) {
      const { reexports, values } = exportsOf(file);
      out(`- ${barrel}: ${[...reexports.map((r) => `* ${r}`), ...values].join(", ")}`);
    }
  }
  out();
}

/** Liệt kê các API route. */
function routeLines() {
  const apiRoot = path.join(root, "src/app/api");
  const entries = [];
  for (const file of walk(apiRoot).filter((f) => f.endsWith("route.ts"))) {
    const text = readFileSync(file, "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    const methods = [];
    const services = new Set();
    for (const statement of source.statements) {
      if (
        ts.isFunctionDeclaration(statement) &&
        statement.name &&
        /^(GET|POST|PUT|PATCH|DELETE)$/.test(statement.name.text) &&
        ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        methods.push(statement.name.text);
      }
      if (ts.isImportDeclaration(statement)) {
        const target = statement.moduleSpecifier.text;
        const named = statement.importClause?.namedBindings;
        if (/^@\/modules\/[a-z]+\/server$/.test(target) && named && ts.isNamedImports(named)) {
          for (const element of named.elements) services.add(element.name.text);
        }
      }
    }
    const route = "/" + posix(path.relative(path.join(root, "src/app"), path.dirname(file)));
    entries.push(
      `${methods.join("/") || "?"} ${route}${services.size ? ` → ${[...services].join(", ")}` : ""}`,
    );
  }
  return entries;
}

/** Liệt kê các trang của ứng dụng. */
function pageLines() {
  const appRoot = path.join(root, "src/app");
  return walk(appRoot)
    .filter((f) => /\/page\.tsx$/.test(posix(f)) && !posix(f).includes("/api/"))
    .map((f) => "/" + posix(path.relative(appRoot, path.dirname(f))))
    .map((p) => (p === "/." || p === "/" ? "/" : p));
}

/** Liệt kê model, enum và migration của Prisma. */
function prismaLines() {
  const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
  const models = [...schema.matchAll(/^model (\w+)/gm)].map((m) => m[1]);
  const enums = [...schema.matchAll(/^enum (\w+)/gm)].map((m) => m[1]);
  const migrations = readdirSync(path.join(root, "prisma/migrations")).filter((n) => /^\d/.test(n));
  return { models, enums, migrations };
}

/** Liệt kê các file tài liệu trong docs. */
function docsLines() {
  return readdirSync(path.join(root, "docs"))
    .filter((n) => n.endsWith(".md"))
    .sort()
    .map((name) => {
      const file = path.join(root, "docs", name);
      const heading =
        readFileSync(file, "utf8")
          .split("\n")
          .find((l) => l.startsWith("# ")) ?? "";
      return `${name} (${sizeKb(file)} KB) — ${heading.replace(/^#\s*/, "").slice(0, 70)}`;
    });
}

/** Liệt kê các file kế hoạch trong docs/plans. */
function plansLines() {
  const dir = path.join(root, "docs/plans");
  return readdirSync(dir)
    .filter((n) => /^\d.*\.md$/.test(n))
    .sort()
    .map((name) => {
      const text = readFileSync(path.join(dir, name), "utf8");
      const status = (text.match(/^- Status: \*\*([^*]+)\*\*/m) ?? [])[1] ?? "";
      return `${name.replace(/\.md$/, "")} (${sizeKb(path.join(dir, name))} KB)${status ? ` — ${status.trim()}` : ""}`;
    });
}

/** Thống kê số lượng file test. */
function testLines() {
  const unit = walk(path.join(root, "src")).filter((f) => /\.test\.(ts|tsx)$/.test(f)).length;
  /** Lấy tên các file test trong một thư mục con theo đuôi file. */
  const names = (sub, suffix) =>
    walk(path.join(root, "src/test", sub))
      .filter((f) => f.endsWith(suffix))
      .map((f) => path.basename(f).replace(suffix, ""));
  return [
    `unit: ${unit} files colocated next to the code (\`*.test.ts(x)\`)`,
    `integration (src/test/integration): ${names("integration", ".integration.test.ts").join(", ")}`,
    `e2e (src/test/e2e): ${names("e2e", ".spec.ts").join(", ")}`,
    `provider (src/test/provider): ${names("provider", ".provider.test.ts").join(", ")}`,
  ];
}

/** Kiểm tra bản đồ repo có còn khớp với commit hiện tại không. */
function check() {
  if (!existsSync(outFile)) {
    console.log("No map yet: run `node scripts/repo-map.mjs`.");
    process.exit(1);
  }
  const sha = (readFileSync(outFile, "utf8").match(/^<!-- repo-map commit: (\w+) -->/m) ?? [])[1];
  if (!sha) {
    console.log("The map has no commit marker: regenerate it.");
    process.exit(1);
  }
  let changed = [];
  try {
    changed = git("diff", "--name-only", `${sha}..HEAD`, "--", "src", "prisma")
      .split("\n")
      .filter(Boolean);
  } catch {
    console.log(`Cannot diff against ${sha} (history rewritten?): regenerate the map.`);
    process.exit(1);
  }
  if (changed.length === 0) {
    console.log(`Map is current (commit ${sha}, no src/prisma change since).`);
    return;
  }
  console.log(`Map is stale: ${changed.length} file(s) changed since ${sha}:`);
  for (const file of changed.slice(0, 25)) console.log(`  ${file}`);
  if (changed.length > 25) console.log(`  … +${changed.length - 25} more`);
  process.exit(1);
}

if (process.argv.includes("--check")) {
  check();
} else {
  const sha = git("rev-parse", "--short", "HEAD");
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  const date = new Date().toISOString().slice(0, 10);
  out("# TripShare repo map");
  out();
  out(`<!-- repo-map commit: ${sha} -->`);
  out(
    `Generated ${date} from \`${branch}\` @ \`${sha}\` by \`node scripts/repo-map.mjs\` (do not edit by hand).`,
  );
  out();
  out(
    "**Navigation only.** It tells you where code lives, not what it does: open the file you are about to edit.",
  );
  out(
    "Before trusting it run `node scripts/repo-map.mjs --check` (lists files changed since the commit above).",
  );
  out();
  out("## Rules in one glance");
  out(
    "- Module rank (a module may import only lower ones): collaboration < identity < trips < expenses, planning < community; expenses and planning never import each other. `shared/` never imports modules.",
  );
  out(
    "- From outside a module import only `@/modules/<m>/server` (server code) or `@/modules/identity/session` (src/app only); `domain/` and `ui/` are imported by path.",
  );
  out(
    "- Commands: `corepack pnpm typecheck|lint|format:check|test:unit|test:integration|test:e2e|build`; gates skill: `gates`. Env files are never read; use `.env.example`.",
  );
  out();
  out("## Modules (src/modules/<m>/{domain,server,ui})");
  out("Format: `file: exported values (+n more)`; `ui/` lists file names per folder.");
  out();
  for (const moduleName of MODULES) moduleSection(moduleName);

  out("## Shared (src/shared)");
  const sharedRoot = path.join(root, "src/shared");
  for (const entry of readdirSync(sharedRoot, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const files = walk(path.join(sharedRoot, entry.name)).filter(isSource);
      out(
        `- ${entry.name}/: ${files.map((f) => describe(f, path.join(sharedRoot, entry.name))).join(" | ")}`,
      );
    } else if (isSource(path.join(sharedRoot, entry.name))) {
      out(`- ${describe(path.join(sharedRoot, entry.name), sharedRoot)}`);
    }
  }
  out();

  out("## API routes (src/app/api, `METHOD path → imported module services`)");
  for (const line of routeLines()) out(`- ${line}`);
  out();

  out("## Pages (src/app, page.tsx)");
  out(pageLines().join(" · "));
  out();

  const prisma = prismaLines();
  out("## Database (prisma/)");
  out(`- Models (${prisma.models.length}): ${prisma.models.join(", ")}`);
  out(`- Enums: ${prisma.enums.join(", ")}`);
  out(`- Migrations: ${prisma.migrations.length}, latest \`${prisma.migrations.at(-1)}\``);
  out();

  out("## Tests");
  for (const line of testLines()) out(`- ${line}`);
  out();

  out('## Docs (source of truth; read a section, not the file: `rg -n "^#{1,2} " docs/<file>`)');
  for (const line of docsLines()) out(`- ${line}`);
  out();

  out("## Plans (docs/plans; each starts with a TL;DR — read that first)");
  for (const line of plansLines()) out(`- ${line}`);
  out();

  writeFileSync(outFile, lines.join("\n"));
  console.log(
    `Wrote ${posix(path.relative(root, outFile))} (${lines.length} lines, ${Math.round(lines.join("\n").length / 1024)} KB)`,
  );
}
