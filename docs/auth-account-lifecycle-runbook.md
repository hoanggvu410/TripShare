# TripShare — M1 Account Lifecycle Runbook

This runbook covers the v1 operational `BANNED` and soft-delete (`DELETED`) transitions. There is no admin role, admin API, admin UI, or self-service account deletion in M1.

## Safety prerequisites

1. Identify the User by immutable `User.id`; do not operate using an unverified display name.
2. Confirm that the configured `DATABASE_URL` targets the intended environment. Never test this procedure on production.
3. Record the reason and operator outside TripShare; M1 does not add an audit/admin subsystem.
4. Use the transaction implementations exported by `src/modules/identity/server/auth-service.ts` (via `@/modules/identity/server`): `banUser(userId)` or `softDeleteUser(userId)`. Do not replace either operation with a standalone `UPDATE User SET status = ...`.
5. Re-read the User after the transaction and verify the postconditions below. Do not log password hashes, OAuth tokens, JWTs, or raw verification/reset tokens.

## Ban an account

Call `banUser(userId)` from a trusted one-off server-side operational context using the environment's normal Prisma configuration.

The transaction must:

- lock the User row;
- set every unused `AuthToken` to used;
- set every authored `PUBLISHED` `PublicPlan` to `UNPUBLISHED`;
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
- set every authored `PUBLISHED` `PublicPlan` to `UNPUBLISHED`;
- replace the email with a unique tombstone value;
- clear the password credential;
- set `User.status = DELETED`;
- preserve the User row and historical foreign keys.

The publication update is part of the same account-lifecycle transaction. If it fails, identity and publication changes roll back together; do not retry either half independently.

Postconditions:

- the original email is free for a new User registration;
- the former Google identity is free to create/link a new User;
- re-registration always produces a new User ID and never restores old memberships/history;
- stale JWTs for the deleted User are blocked by the current-User status check.

## Effect on likes and public comments (Wave B)

Neither transition touches `PublicPlanLike` or `PublicPlanComment`; the effect is applied when reading:

- Likes of `BANNED` and `DELETED` accounts stay in `PublicPlan.likeCount` (plan 31 B-D5).
- Comments of a `DELETED` account stay visible under the name **"Deleted user"**.
- Comments of a `BANNED` account are hidden while the account is banned and reappear if the status returns to `ACTIVE`; nothing is rewritten.
- The plans the account authored are already unpublished by the transaction, so likes, views and comments on them disappear from the public site with them and return if the plan is published again.

## Effect on trip photos (Wave D)

Neither transition touches `TripPhoto` rows or their files. The plans the account authored are unpublished by the transaction, so their photos disappear from the public site with them and return if the plan is published again (a republish copies the Trip's current photo order). The Trip and its photos stay for its members. Files are deleted when a photo or its Trip is deleted by the owner; if a photo must go sooner, see "Gỡ ảnh vi phạm" in the release runbook.


## Moderating a public comment by hand (Wave B)

There is no report button and no admin UI. The plan author and the comment author can delete a comment in the app. For anything else, soft-delete it in the database (same effect as the in-app delete; the row and text are kept for review):

```sql
UPDATE "PublicPlanComment" SET "deletedAt" = now() WHERE "id" = '<commentId>' AND "deletedAt" IS NULL;
-- restore a wrongly hidden comment:
UPDATE "PublicPlanComment" SET "deletedAt" = NULL WHERE "id" = '<commentId>';
```

Identify the comment by its `id` (and `publicPlanId`) first; never run these statements without a `WHERE` on `id`. `likeCount` and `viewCount` must never be edited by hand: `likeCount` always equals the number of `PublicPlanLike` rows of the plan.

## Failure handling

Both functions use a single database transaction. If any write fails, including publication unpublish, the whole transition rolls back. Do not manually complete only the remaining statements. Investigate the failure, verify the current row/token/account/publication state, then retry the complete function.

`DELETED` is treated as an identity release, not a reversible suspension. Do not restore the tombstoned row to recreate access; a returning person registers/signs in as a new User. `BANNED` preserves identity specifically to prevent reuse.
