import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Module boundaries (docs/plans/21-ref-01-modular-monolith-plan.md §4).
// A module never imports a module ranked at or above it, in any layer (type imports included).
// UI that combines several modules lives in src/app/**/_components. A dynamic import() is not seen by
// no-restricted-imports, so modules may not use one to reach another module at all: a lower module
// takes the higher one's function as an argument from src/app (plan 41 L25).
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

const direction = (self) =>
  higherModules(self).length === 0
    ? []
    : [
        {
          group: higherModules(self),
          message: `${self} must not depend on a module ranked at or above it (collaboration < identity < trips < expenses, planning < community).`,
        },
      ];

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
        group: serverInternals(m),
        message: "Import other modules' server code via @/modules/<m>/server.",
      },
      ...direction(m),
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
          "@/shared/db",
          "@/shared/env/server",
          "@/shared/ui",
          "@/shared/ui/*",
          "@/shared/layout",
          "@/shared/layout/*",
          "react",
          "react/*",
          "react-dom",
          "next",
          "next/*",
        ],
        message: "domain/ is pure: no server, UI, framework or database imports.",
      },
      ...direction(m),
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
      ...direction(m),
    ],
  ),
  ...(direction(m).length ? [restrict([`src/modules/${m}/*.ts`], direction(m))] : []),
]);

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...moduleRules,
  {
    files: ["src/modules/**", "src/shared/**"],
    ignores: TESTS,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "ImportExpression[source.value=/^@\\/(modules|app)\\//]:not([source.value=/\\/ui\\//])",
          message: "No dynamic import() across modules: pass the function in from src/app.",
        },
      ],
    },
  },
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
