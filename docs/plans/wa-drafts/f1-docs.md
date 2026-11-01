# WA-F1 — doc text for the Orchestrator

Drafts only; shared docs are not edited by the task. Each block names its insertion point.

## `docs/13-ui-ux-spec.md`

Replace the bullets of the section "Sign in / Create account (Wave A, A-D11, A-D12)" (added from `docs/plans/wa-drafts/a4-docs.md`) that describe the frame size and scrolling with:

```markdown
- Both forms open in the same ticket popup (landing soft navigation, a typed `/login` or `/register`, or a redirect). The popup is one fixed frame (`AuthTicket size="account"`): 1040px wide (`max-w-[65rem]`) and an explicit height, `min(40rem, 100dvh - 2rem)` from 640px wide up and `min(48rem, 100dvh - 2rem)` below that (the stacked mobile form is taller). The height is never a minimum, so the form can no longer stretch the frame. The photo column (from 1024px wide) fills the frame with `object-cover`; its size, crop and text position are identical in both modes and in every state (errors, loading). Switching tabs changes only the fields.
- Same skeleton in both modes: tabs, the heading ("Welcome back" / "Create account"; no visible subtitle, the dialog keeps a screen-reader-only description), the field block, the status slot, the primary button, "or", "Continue with Google". From 640px wide up Create account uses two-column rows (Your name | Email, Password | Confirm password) and Sign in single full-width rows (Email, Password) in the same two slots, so the primary button and Google sit at the same height in both. Below 640px Create account stacks four fields and is taller than Sign in; the frame is the same.
- "Forgot password?" sits at the end of the Password label line, so it takes no row. The password length rule is the Password placeholder ("12–128 characters") plus text for assistive tech linked with `aria-describedby`; it takes no row. The Confirm password match error appears under that field (it pushes the button down by one line; the frame does not change).
- One status line at a time between the fields and the button: the "Email verified" / "Password reset" notice, or an error that replaces it.
- Nothing scrolls in the popup at 1280×680, 1366×657, 1440×900, 1920×950 or 390×844 (light and dark). On a screen shorter than the form, only the form column scrolls (it has `overflow-y-auto`); the photo and the popup never scroll.
```

## `docs/09-testing-strategy.md`

Add to the E2E list for `landing-flow.spec.ts`: "At 1280×680 and 390×844 the sign-in and create-account popups have the same dialog box and photo box (size and position), no scrolling in the dialog or the form column, and all create-account fields are in the viewport (WA-F1)."

## `docs/plans/28-ui-02-travel-ticket-theme-plan.md` (note, optional)

The sign-in popup's heading for create account is now "Create account" (was "Plan your next trip" with the subtitle "Make an account, then send the link to your group."); the sign-in subtitle "Sign in to pick up where your group left off." is removed.
