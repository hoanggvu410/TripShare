# TripShare — M1 Account Lifecycle Runbook

This runbook covers the v1 operational `BANNED` and soft-delete (`DELETED`) transitions. There is no admin role, admin API, admin UI, or self-service account deletion in M1.

## Safety prerequisites

1. Identify the User by immutable `User.id`; do not operate using an unverified display name.
2. Confirm that the configured `DATABASE_URL` targets the intended environment. Never test this procedure on production.
3. Record the reason and operator outside TripShare; M1 does not add an audit/admin subsystem.
4. Use the transaction implementations exported by `src/services/auth-service.ts`: `banUser(userId)` or `softDeleteUser(userId)`. Do not replace either operation with a standalone `UPDATE User SET status = ...`.
5. Re-read the User after the transaction and verify the postconditions below. Do not log password hashes, OAuth tokens, JWTs, or raw verification/reset tokens.

## Ban an account

Call `banUser(userId)` from a trusted one-off server-side operational context using the environment's normal Prisma configuration.

The transaction must:

- lock the User row;
- set every unused `AuthToken` to used;
- set `User.status = BANNED`;
- preserve the original email;
- preserve every OAuth `Account` identity;
- preserve the User row and historical foreign keys.

Postconditions:

- credentials and Google sign-in are rejected without exposing the specific disabled state;
- a stale JWT may still decode, but every protected request resolves the current User and returns/redirects as disabled;
- the email and Google identity cannot be registered or linked to another User.

## Soft-delete an account

Call `softDeleteUser(userId)` from a trusted one-off server-side operational context.

The transaction must:

- lock the User row;
- set every unused `AuthToken` to used;
- delete/unlink every OAuth `Account` for the User;
- replace the email with a unique tombstone value;
- clear the password credential;
- set `User.status = DELETED`;
- preserve the User row and historical foreign keys.

M1 has no `PublicPlan` table. The required publication-unpublish step is added with the real table in M6; do not create an early placeholder table or hook.

Postconditions:

- the original email is free for a new User registration;
- the former Google identity is free to create/link a new User;
- re-registration always produces a new User ID and never restores old memberships/history;
- stale JWTs for the deleted User are blocked by the current-User status check.

## Failure handling

Both functions use a single database transaction. If any write fails, the whole transition rolls back. Do not manually complete only the remaining statements. Investigate the failure, verify the current row/token/account state, then retry the complete function.

`DELETED` is treated as an identity release, not a reversible suspension. Do not restore the tombstoned row to recreate access; a returning person registers/signs in as a new User. `BANNED` preserves identity specifically to prevent reuse.
