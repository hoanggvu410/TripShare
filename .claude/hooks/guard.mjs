// PreToolUse guard for Bash, Read and Grep (see .claude/settings.json).
// - Blocks reading secret env files (.env, .env.local, .env.*.local, ...); .env.example stays readable.
// - Blocks git/prisma commands that AGENTS.md forbids, and asks before commands that wipe or reseed data.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf8"));
const tool = input.tool_name;
const args = input.tool_input ?? {};

// Matches a path segment naming an env file other than .env.example / .env.sample.
const SECRET_ENV = /(^|[\s"'`=/\\:<(])\.env(?!\.(example|sample)\b)(\.[\w.-]+)?(?=$|[\s"'`;|&)>])/;

const BASH_DENY = [
  [
    /\bgit\s+add\s+(.*\s)?(\.|-A|--all)(\s|$)/,
    "Stage explicit files only (AGENTS.md: no broad `git add`).",
  ],
  [/\bgit\s+reset\s+(.*\s)?--hard\b/, "`git reset --hard` discards user-owned work (AGENTS.md)."],
  [/\bgit\s+stash\b/, "Do not auto-stash user-owned changes (AGENTS.md)."],
  [/\bgit\s+clean\b/, "`git clean` deletes untracked user files (AGENTS.md)."],
  [
    /\bprisma\s+migrate\s+reset\b/,
    "`prisma migrate reset` drops the database; migrations stay sequential and guarded.",
  ],
];

const BASH_ASK = [
  [
    /\btest:e2e\b|\bplaywright\s+test\b/,
    "E2E global setup truncates the User table in the test database.",
  ],
  [/seed-demo-trips/, "The demo seed deletes and recreates its fixture trips."],
];

function decide(decision, reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

const envReason = "Reading secret env files is blocked; use .env.example for variable names.";

if (tool === "Bash") {
  const command = String(args.command ?? "");
  if (SECRET_ENV.test(command)) decide("deny", envReason);
  for (const [pattern, reason] of BASH_DENY) if (pattern.test(command)) decide("deny", reason);
  for (const [pattern, reason] of BASH_ASK) if (pattern.test(command)) decide("ask", reason);
} else if (tool === "Read" || tool === "Grep") {
  const target = String(args.file_path ?? args.path ?? "");
  const glob = String(args.glob ?? "");
  if (SECRET_ENV.test(" " + target) || SECRET_ENV.test(" " + glob)) decide("deny", envReason);
}
process.exit(0);
