import { rm } from "node:fs/promises";
import path from "node:path";

import { Client } from "pg";

import { warmUpServer } from "./warm-up";

export default async function globalSetup() {
  const connectionString = process.env.DATABASE_URL_TEST;
  if (!connectionString) throw new Error("DATABASE_URL_TEST is required for E2E tests.");

  const databaseName = new URL(connectionString).pathname.replace(/^\//, "").toLowerCase();
  if (!databaseName.includes("tripshare_test") || databaseName.includes("prod")) {
    throw new Error("Refusing to clean a database that is not the dedicated TripShare test DB.");
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('TRUNCATE TABLE "User" CASCADE');
  } finally {
    await client.end();
  }

  await rm(path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl"), { force: true });

  // Playwright starts the webServer before global setup, so the dev server is already up.
  await warmUpServer("http://localhost:3000");
}
