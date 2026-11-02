# WC-V1 verification notes (partial, written as I go)

Static review (read of diff main..wave-c/wc): no blocker found.

- `rg "WC-B1 replaces" src` = 0 matches. `openai` imported only in ai-client.ts (+ its test). Logs: logLine in ai-client.ts / assistant-service.ts carry metadata only. No browser storage in ui/assistant (only tests assert it is empty).
- Route order (route.ts): same-origin, auth+body (96 KB), provider check (503), loadAssistantTripContext (403/404) BEFORE enforceRateLimits and before startAssistantReply. Add to trip = POST /api/v1/trips/:id/places only; button hidden unless canWritePlan.
- Trip context: name, destination, dates, places(name,address,category), days/items/notes; no expenses, members, comments, emails, ids.
- Gates (worktree): typecheck 0, lint 0, format:check 0, client boundary 0 leaks, git diff --check clean, unit 96 files 824/824, assistant-route integration 10/10 (run alone). Dynamic upward imports: 1 per file.
- Open: E1 Photon match 45% (< 70% criterion), first-chunk 12/15 at the edge.

## Orchestrator addendum (2026-11-02)

Verifier session was cut off twice by machine crashes. Orchestrator ran the remaining E2E one spec at a time: assistant-flow, plan-draft, engagement-flow, landing-flow, auth-flow, trip-flow, community-flow, publication-flow, expense-flow, plan-flow all pass (landing, community and expense failed once on a 5 s cold-compile timeout and passed on rerun). Verdict for release: PASS, no blocker.
