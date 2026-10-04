import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const projectDirectory = fileURLToPath(new URL("../", import.meta.url));
let testEnvironment;

try {
  testEnvironment = dotenv.parse(readFileSync(new URL("../.env.test.local", import.meta.url)));
} catch {
  console.error("Cannot load .env.test.local.");
  process.exit(1);
}

let databaseName;
try {
  const databaseUrl = new URL(testEnvironment.DATABASE_URL_TEST);
  if (databaseUrl.protocol !== "postgresql:") throw new Error("Invalid protocol.");
  databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
} catch {
  console.error("DATABASE_URL_TEST must be a PostgreSQL URL for tripshare_test.");
  process.exit(1);
}

if (databaseName !== "tripshare_test") {
  console.error("Refusing to start: database must be exactly tripshare_test.");
  process.exit(1);
}

for (const key of [
  "AUTH_SECRET",
  "TRIP_INVITE_SECRET",
  "LIVEBLOCKS_SECRET_KEY",
  "LIVEBLOCKS_WEBHOOK_SECRET",
]) {
  if (!testEnvironment[key]?.trim()) {
    console.error(`Refusing to start: ${key} is missing from .env.test.local.`);
    process.exit(1);
  }
}

const childEnvironment = {
  ...process.env,
  ...testEnvironment,
  // Next dev normally loads .env.local. Test mode keeps dev credentials out.
  NODE_ENV: "test",
  DATABASE_URL: testEnvironment.DATABASE_URL_TEST,
};

const probe = process.argv.includes("--check");
const child = spawn(
  process.execPath,
  probe
    ? [
        "-e",
        `const db = new URL(process.env.DATABASE_URL).pathname.slice(1);
         if (db !== "tripshare_test" || process.env.DATABASE_URL !== process.env.DATABASE_URL_TEST ||
             !process.env.LIVEBLOCKS_SECRET_KEY || !process.env.LIVEBLOCKS_WEBHOOK_SECRET ||
             process.env.NODE_ENV !== "test") process.exit(1);
         console.log("child database: tripshare_test");
         console.log("child liveblocks: configured");
         console.log("child webhook: configured");`,
      ]
    : [
        fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)),
        "dev",
        "--port",
        "3000",
      ],
  { cwd: projectDirectory, env: childEnvironment, stdio: "inherit" },
);

child.on("error", () => {
  console.error("Could not start the test server process.");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
