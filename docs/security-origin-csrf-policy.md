# TripShare — Origin and CSRF Policy Draft

**Status:** Implemented for M2 custom cookie-authenticated Trip, membership and invitation mutations. M1 custom email-auth endpoints remain anonymous or raw-token authenticated, while sign-in/sign-out remain Auth.js-owned.

## Scope

This policy applies to custom state-changing Route Handlers (`POST`, `PUT`, `PATCH`, and `DELETE`) that authenticate through browser cookies. Auth.js-owned endpoints continue to use the CSRF/origin protections provided by the pinned Auth.js version and must be verified against that version before M1 ships.

## Required behavior for custom mutations

1. Resolve the canonical application origin from validated server configuration introduced with M1.
2. Require a syntactically valid `Origin` header for browser cookie-authenticated mutations and compare its origin exactly with the configured application origin.
3. Reject a missing, malformed, or cross-origin value before reading or mutating business data. Do not fall back to public access when origin or private configuration is missing.
4. Keep session cookies `HttpOnly`, `Secure` in production, and at least `SameSite=Lax`; cookie settings do not replace the server-side origin check.
5. Treat non-browser/API authentication as a separate future contract. Do not weaken the browser rule to accommodate an API mode that is not in scope.
6. Never log cookie values, auth tokens, verification/reset tokens, or rejected secret configuration.

## Custom cookie-authenticated mutation gate

M2 resolves canonical origin from validated `APP_URL` and rejects missing or cross-origin `Origin` before custom mutation handlers change business data. Route/API regression coverage must continue to include same-origin success and rejected missing/cross-origin cases. This policy does not add a second CSRF mechanism or override framework-owned Auth.js routes.
