# WA-A4 — doc text for the Orchestrator (O2)

Drafts only; shared docs are not edited by the task. Each block names its insertion point.

## `docs/03-api-routes.md`

### 1. Auth route table, row `POST /api/v1/auth/register` (line ~68)

Replace the request column `{name,email,password,callbackUrl?}` with
`{name,email,password,confirmPassword,callbackUrl?}` and append to the notes column:
"`confirmPassword` must equal `password` (A-D12); it is checked and dropped before the service".

### 2. "Email/password validation matrix", new row after `password` (line ~84)

```markdown
| `confirmPassword` | register only: required string, maximum 128 characters, exactly equal to `password` | compared exactly (no trim or normalization); a mismatch returns `400 VALIDATION_ERROR` with the issue on `confirmPassword`; never stored, logged or passed to the service (Wave A, A-D12) |
```

Unchanged: the other four custom auth endpoints, the error codes, the rate limit (`POST /auth/register` 5/hour/IP) and the strict-object rule (an unknown field is still `400`).

## `docs/13-ui-ux-spec.md`

Insert after the "Authentication" screen list in §11 Screen inventory (after the `Reset Password` code block, line ~448):

```markdown
### Sign in / Create account (Wave A, A-D11, A-D12)

- Both forms open in the same ticket popup (landing soft navigation, a typed `/login` or `/register`, or a redirect). The popup keeps one width and one height in both modes, set by the taller create-account form (`AuthTicket size="account"`: `min-height: min(50rem, 100dvh - 2rem)`). Switching tabs never resizes the frame; the tabs and heading stay put, and the shorter sign-in form leaves space at the bottom.
- At 1440×900 and 390×844 (light and dark) nothing scrolls inside the popup. On a shorter screen the frame is capped at `100dvh - 2rem` and only the form that does not fit scrolls, so no control is cut off.
- Create account fields: Your name, Email, Password (hint "12–128 characters.", linked with `aria-describedby`), **Confirm password**. Each password field has its own visibility toggle: "Show password" and "Show password confirmation" (the second name never contains "Confirm password", so a label lookup finds only the field).
- Confirm password match: no error while typing; after the field is left with a value, or on submit, a mismatch shows "Passwords don't match." under the field (`aria-invalid`, described by the message). Submit with a mismatch sends no request and focuses the field. The error clears as soon as the two match. After a failed request both password fields are cleared.
- "or" + "Continue with Google" sits under both forms in the same place and style. It shows only when `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set; Google creates or links the account under `docs/04` §5. While Google redirects, both actions are disabled; a failure shows the alert and toast "Google sign-in is temporarily unavailable."
```

## `docs/09-testing-strategy.md` (optional)

E2E registration helpers fill `Confirm password` (exact label) after `Password`. Suggested follow-up (outside A4's allowlist): a Playwright check in `landing-flow.spec.ts` that the popup's bounding box is identical for `/login` and `/register` and that `scrollHeight <= clientHeight` at 1440×900 and 390×844.
