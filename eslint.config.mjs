import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Module boundaries (docs/21-ref-01-modular-monolith-plan.md §4).
// Lower modules never import higher ones at the server/domain layers; ui/ may compose any module's
// ui/ and domain/. Dynamic import() is not checked by no-restricted-imports.
const MODULE_ORDER = {
  collaboration: 0,
  identity: 1,
  trips: 2,
  expenses: 3,
  planning: 3,
  community: 4,
};
const MODULES = Object.keys(MODULE_ORDER);
const TESTS = ["**/*.test.ts", "**/*.test.tsx", "src/test/**"];

const serverInternals = (self) =>
  MODULES.filter((m) => m !== self).map((m) => `@/modules/${m}/server/*`);

const higherModules = (self) =>
  MODULES.filter((m) => m !== self && MODULE_ORDER[m] >= MODULE_ORDER[self]).map(
    (m) => `@/modules/${m}/**`,
  );

const restrict = (files, patterns, ignores = []) => ({
  files,
  ignores: [...TESTS, ...ignores],
  rules: { "no-restricted-imports": ["error", { patterns }] },
});

const moduleRules = MODULES.flatMap((m) => [
  restrict(
    [`src/modules/${m}/server/**`],
    [
      {
        group: [...serverInternals(m), ...higherModules(m)],
        message:
          "Import other modules' server code via @/modules/<m>/server; keep dependencies pointing to lower modules.",
      },
      { group: [`@/modules/*/ui/*`, "@/modules/*/ui/**"], message: "server/ must not import ui/." },
      {
        group: ["@/modules/*/session"],
        message: "identity/session is request-bound; import it only from src/app.",
      },
    ],
  ),
  restrict(
    [`src/modules/${m}/domain/**`],
    [
      {
        group: [
          "@/modules/*/server",
          "@/modules/*/server/*",
          "@/modules/*/session",
          "@/modules/*/ui/**",
          ...higherModules(m),
          "@/shared/db",
          "@/shared/env/server",
          "@/shared/ui/*",
          "@/shared/layout/*",
          "react",
          "react-dom",
          "next",
          "next/*",
        ],
        message: "domain/ is pure: no server, UI, framework or database imports.",
      },
    ],
  ),
  restrict(
    [`src/modules/${m}/ui/**`],
    [
      {
        group: [
          "@/modules/*/server",
          "@/modules/*/server/*",
          "@/modules/*/session",
          "@/shared/db",
          "@/shared/env/server",
        ],
        allowTypeImports: true,
        message: "ui/ may only import types from server code.",
      },
    ],
  ),
]);

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...moduleRules,
  restrict(
    ["src/app/**", "src/shared/layout/**"],
    [
      {
        group: MODULES.map((m) => `@/modules/${m}/server/*`),
        message: "Import module server code via @/modules/<m>/server (or identity/session).",
      },
    ],
  ),
  restrict(
    ["src/shared/**"],
    [{ group: ["@/modules/**"], message: "shared/ must not depend on modules." }],
    ["src/shared/layout/**"],
  ),
  globalIgnores([".next/**", "coverage/**", "next-env.d.ts"]),
]);
