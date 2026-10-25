# AI-01 F1 — text for `docs/13-ui-ux-spec.md`

Draft by the Frontend Agent (AI-01-F1). The Orchestrator merges it in O2. Each block names its
insertion point. Phase 2 (page + entry links) may still adjust the "Entry points" lines.

## 1. §11 Screen inventory → `## Creation`

Replace the code block with:

```text
Create Trip
Plan with AI (draft → review → create Trip)
```

## 2. New section after `# 29. Create Trip` (before `# 30. Small edit flows`)

```markdown
# 29.1 Plan with AI (AI-01)

Route `/trips/new/draft` (authenticated `ACTIVE` user). Shown only when the server has an AI key
(`isPlanDraftEnabled()`); otherwise the route is 404 and no entry point is rendered.

Entry points: a "Plan with AI" link on Create Trip and in the My Trips empty state. No navbar item.

One client flow, four states, one `h1` each:

1. **Request form** — destination; days stepper 1–7 (number input with "Fewer days" / "More days"
   buttons); interests as checkbox chips (1–5; the rest are disabled at 5, "N of 5 chosen");
   pace, budget and "Travelling as" as native radio groups; optional note with an `N/500` counter.
   The D9 privacy notice sits directly under the note field and is linked to it with
   `aria-describedby`. A ticket on the right (above the form on mobile) previews the request, like
   Create Trip. Validation uses the frozen `planDraftRequestSchema`; errors are inline and focus
   moves to the first invalid field.
2. **Waiting** — "Usually takes under a minute", skeleton day boards and a map placeholder; focus
   moves to the heading; **Cancel** aborts the request (AbortController) and returns to the filled
   form, or to the previous draft when regenerating.
3. **Preview** — yellow "AI draft — check opening hours before you go" badge, title, facts
   (destination, days, stops), actions **Create trip** (dialog), **Generate again**, **Edit
   request**; a "Check before you create" panel lists removed places with their reason (not found /
   too far), days with no stops left and interests with no stops; then the shared snapshot body
   (trip notes, day-by-day departure boards, map) used by Public Plan Detail.
4. **Failed** — for 502 and 503 (and network errors): title, plain explanation, **Try again**,
   **Edit request**, and "Back to your last draft" when one exists.

Errors by code:

| Code | Where |
| --- | --- |
| 422 `DESTINATION_NOT_FOUND` | destination field marked invalid, focused, with the message |
| 429 `RATE_LIMITED` | alert above the submit button: "Try again in about N minutes/hours" from `Retry-After` |
| 400 / 401 / 403 | alert above the submit button (401 adds a Sign in link) |
| 502 `AI_DRAFT_FAILED` | Failed state with Try again |
| 503 `AI_UNAVAILABLE`, `GEOCODING_UNAVAILABLE` | Failed state, message per code |

Create trip dialog (after the Clone dialog): Trip name (default: draft title), Departure date,
Currency (VND / USD / EUR / JPY, as on Create Trip). `POST /api/v1/plan-drafts/trips`, then redirect
to `/trips/[id]/plan`. 400 / 401 / 403 / 429 stay in the dialog as an alert.

Storage (D5): the request and the latest draft live in page state and `sessionStorage`
(`tripshare-plan-draft`, every access in try/catch) so a reload keeps the draft; the key is cleared
when the Trip is created. The draft is sent only to `POST /api/v1/plan-drafts/trips`.
```

## 3. §63 Screen, data and permission contract — new rows (after "Clone")

```markdown
| Plan with AI       | `POST /api/v1/plan-drafts`                               | authenticated `ACTIVE` user; hidden without an AI key  |
| Create from draft  | `POST /api/v1/plan-drafts/trips`                         | authenticated `ACTIVE` user                            |
```

## 4. §62 V1 application routes → Protected routes

Add `/trips/new/draft` after `/trips/new`, with the note: "only when an AI key is configured
(AI-01)".
