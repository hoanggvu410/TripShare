# TripShare — Detailed M4 Implementation Plan

**Status (2026-10-03):** D-M4-01/02/03 remain approved. Production M4 code and migration `004_place_archive` are implemented; the migration is applied to `tripshare_test` and `tripshare_dev` without resetting dev. Liveblocks TEST dashboard webhook delivery/recovery smoke and all local automated gates pass, including two-browser Playwright; **M4 exit gate PASSED**. M5 has not started.

This plan refines `docs/plans/15-m4-m8-implementation-plan.md` using actual `@liveblocks/*` 3.24.2 behavior observed against the dedicated test project on 2026-09-30 and the approved D-M4-03 replacement for C07. It preserves permission semantics and the M3/M4 Yjs boundary.

## Verification matrix

| Gate | Result | Verified behavior | Production consequence |
|---|---|---|---|
| T1 active permission revocation | **PASS with hardened cutover** | `updateRoomId` disconnects every active socket with code `4006`. Clearing all default/group/user accesses before rename prevents cached ID tokens from entering quarantine. Recreated canonical permissions make VIEW read-only and removed/disabled users receive `4001`; OWNER remains write. | Use `clear access → rename → snapshot → recreate → verify`, never cooperative reconnect as the correctness boundary. |
| T2 two-second trigger | **PASS** | Provider update reset a client-side trailing timer; after ~2 seconds a sync hint with body `{}` and Trip ID only in the URL path caused the server to derive `trip:<tripId>` and fetch authoritative binary. | Use a timer while the page is alive, then a normal request. Never run a timer after an HTTP response or accept editable payload/room ID. |
| T3 sync serialization | **PASS** | Two real PostgreSQL transactions contending for the same two-key advisory transaction lock serialized. Each Liveblocks fetch ran only after lock acquisition; observed external fetches were 58–68 ms in the spike. | Hold the per-Trip transaction lock across authoritative fetch, validation and atomic DB projection, with timeout/metrics. |
| T4 old Place hard-delete race | **FAIL for superseded invariant** | Cutover isolates the old socket, but a later authorized replay can put the ID in canonical; provider does not validate Place IDs. | D-M4-03 replaces hard delete with persistent tombstones. Production archive/current-reference guard, archived same-Trip references, and no-resurrection behavior are covered by provider and PostgreSQL tests. |
| Revised M4 gate | **Automated local gates pass; dashboard smoke pending** | Permission cutover and Place tombstones are implemented in production paths. Archived same-Trip references remain known tombstones; nonexistent/cross-Trip IDs fail materialization. | Keep M4 open until real signed webhook delivery and browser-close recovery are smoke-tested in the Liveblocks test/development project. |

Additional verified results:

- Binary API round-trip, private room creation and convergence passed.
- Unauthorized identity was disconnected with code `4001`.
- Idempotent concurrent bootstrap preserved newer live state and did not overwrite it with SQL.
- Webhook signature verification accepted a valid `ydocUpdated` payload and rejected an invalid signature.
- All temporary test rooms are deleted best-effort after the suite.
- Rename returns code `4006`, permanently disconnects sockets, and leaves the client room object pointed at the old deterministic ID.
- Without pre-rename access clearing, a cached ID token can connect and write to the quarantine ID revealed by `4006`; clearing every access entry prevents this with `4001`.
- Deterministic `trip:<tripId>:quarantine` plus provider room resources is sufficient for tested crash recovery; no persistent DB cutover fields are required.

## 1. M4 scope and non-goals

M4 completes collaborative Plan editing: add/remove items, same-day reorder, cross-day move, day/item notes and item `startTime`; Liveblocks authorization; minimal presence; two-second persistence; PostgreSQL materialized read model; retries/reconnect/recovery; and D-M4-03 authoritative-reference guard plus Place archive.

Non-goals: Expense, Community, route optimization, offline-first guarantees, Redis, queue, worker, custom WebSocket, repository layer, file upload, REST itinerary item writes, Comment changes, or redesigning the approved Plan UI.

## 2. Current M3 baseline

- `src/domain/plan/yjs-document.ts` defines schema version 1 with stable day/item IDs, 1-based `dayIndex`, 0-based item `order`, calendar dates and optional notes/startTime.
- `Trip` creation stores a valid encoded empty Yjs document.
- `GET /api/v1/trips/:tripId/itinerary` reads PostgreSQL only.
- `Itinerary`/`ItineraryItem` and Place `onDelete: Restrict` exist; `Place.archivedAt` and production materialization do not yet exist.
- Plan UI displays real Place/Comment/read-model data but remains read-only for itinerary edits.
- Trip date PATCH currently updates SQL dates without coordinating Yjs; M4 must resolve that boundary.

## 3. Exact pinned dependencies

| Package/runtime | Version | Spike evidence |
|---|---:|---|
| Node | `24.20.x` | current project engine and spike runtime |
| pnpm | `12.6.0` | current package manager |
| Next.js | `16.3.6` | existing application |
| React / React DOM | `19.3.0` | existing application; accepted by installed Liveblocks React peer range |
| TypeScript | `6.0.3` | isolated suite and project typecheck |
| `@liveblocks/client` | `3.24.2` | real room connections, status/error, `getSelf().canWrite`, `reconnect()` |
| `@liveblocks/react` | `3.24.2` | pinned same family; production integration not yet written |
| `@liveblocks/node` | `3.24.2` | rooms, ID tokens, binary Yjs, permission update, webhook verification, events |
| `@liveblocks/yjs` | `3.24.2` | `getYjsProviderForRoom`, provider sync and Y.Doc |
| `yjs` | `13.6.27` | canonical encode/decode and delta updates |

Installed types confirm `identifyUser`, `createRoom`, `upsertRoom`, `updateRoom`, `updateRoomId`, `getActiveUsers`, `iterRooms`, `broadcastEvent`, `sendYjsBinaryUpdate`, `getYjsDocumentAsBinaryUpdate`, `deleteRoom`, `WebhookHandler.verifyRequest`, client `room.reconnect()` and Yjs provider APIs. No supported per-user force-disconnect method was found; the verified strict permission protocol uses access clearing plus `updateRoomId` to disconnect the entire room.

References: [Liveblocks authentication](https://liveblocks.io/docs/api-reference/authentication), [permissions](https://liveblocks.io/docs/authentication/permissions), [Node API](https://liveblocks.io/docs/api-reference/liveblocks-node), [Yjs API](https://liveblocks.io/docs/api-reference/liveblocks-yjs), [webhooks](https://liveblocks.io/docs/platform/webhooks).

## 4. Environment variables

Required locally and in deployed server runtime:

```text
LIVEBLOCKS_SECRET_KEY
```

If section 22 recovery webhook is included:

```text
LIVEBLOCKS_WEBHOOK_SECRET
```

Use different Liveblocks projects for development/test/production. Both values are server-only, validated in the existing env system, never prefixed `NEXT_PUBLIC_`, returned to clients, logged, committed or copied into docs. Provider tests load only `.env.test.local`.

## 5. Room ID and lifecycle

- Normal active room ID is exactly `trip:<tripId>` and is always derived server-side.
- Room is private: `defaultAccesses: []`.
- Room metadata may contain only non-secret operational identifiers/version, not private Plan content.
- Creation is idempotent. The room is available only after bootstrap completes.
- Normal reconnect never pushes SQL state into an already canonical live document.
- Trip deletion must remove its Liveblocks room as an external side effect with explicit failure handling; the DB transaction cannot atomically include provider deletion. Exact retry/compensation belongs in the M4 slice and must not pretend cross-system atomicity.
- D-M4-01 is approved. Cutover uses deterministic `trip:<tripId>:quarantine`; one advisory lock permits only one cutover per Trip. Normal auth accepts only `trip:<tripId>` and never issues quarantine access.
- `updateRoomId` disconnects active sockets with `ROOM_CONNECTION_ERROR` code `4006`; the error reveals the new room ID and the client room object retains its original ID.
- Before rename, clear `defaultAccesses`, every `groupsAccesses` entry and every `usersAccesses` entry. Without this step a cached ID token can join/write quarantine; with it the same token is rejected with `4001`.
- Quarantine is the immutable recovery snapshot boundary. If both canonical and quarantine exist, reapply the quarantine update idempotently, enforce current DB-derived permissions, verify canonical, then delete quarantine.
- Binary reads for the old ID can be briefly stale after rename. Readiness requires the canonical room resource to exist **and** its Yjs document to validate; a binary response alone is insufficient.

## 6. Room bootstrap algorithm

For realtime auth:

1. Resolve ACTIVE user, Trip and membership from PostgreSQL.
2. Acquire the per-Trip advisory transaction lock.
3. Call idempotent `createRoom(trip:<tripId>, { defaultAccesses: [] })`.
4. Fetch authoritative Liveblocks binary.
5. If a valid canonical root already exists, preserve it; do not send SQL `docState`.
6. If no canonical document exists, load and validate `YjsDocument.docState`, then send that exact binary once. Concurrent identical Yjs updates are idempotent.
7. Fetch/decode again and verify schema before releasing the lock.
8. Only then issue auth material to the client.

All auth/initialization instances use the same advisory key, so a client cannot enter an uninitialized room through this application. A crash after room creation but before initialization leaves an empty room; the next locked initializer safely resumes. A crash after binary send is safe because the next initializer detects canonical live state.

M2 SQL documents are intentionally empty. Under approved D-M4-02, first M4 bootstrap materializes one canonical day per Trip calendar day with stable IDs before opening auth.

## 7. Realtime authentication flow

`POST /api/v1/trips/:tripId/realtime-auth`:

1. Resolve authenticated ACTIVE User; do not trust a client user ID.
2. Query current Trip membership, role and `planMode` from DB without permission caching.
3. Run/await room bootstrap.
4. Derive the caller’s access and update that room user access when necessary.
5. Call `identifyUser` for the server-resolved identity and return only the SDK auth response.

The route rejects missing Trip, non-member and disabled user. Client cannot submit desired permission, room ID or group IDs. Token issuance does not replace ongoing lifecycle propagation in section 25.

## 8. Permission mapping

| DB state | Liveblocks access |
|---|---|
| OWNER + ACTIVE | `['*:write']` |
| MEMBER + ACTIVE + EDIT | `['*:write']` |
| MEMBER + ACTIVE + VIEW | `['*:read']` |
| non-member / removed / disabled | no user access entry; auth denied |

UI derives `canWrite` from `room.getSelf()?.canWrite` after connection/reconnect, but server DB authorization remains authoritative for HTTP routes. Client state only hides/disables controls; it cannot grant permission.

## 9. Active permission revocation strategy

D-M4-01 is approved and the exact permission cutover is verified:

1. Acquire the per-Trip advisory transaction lock; realtime auth for the same Trip waits on this lock.
2. Read current room accesses, set default access empty, and set every user/group access entry to `null`.
3. Call `updateRoomId({ currentRoomId: trip:<id>, newRoomId: trip:<id>:quarantine })`.
4. Treat error `4006` as intentional cutover UI state. All active sockets are permanently disconnected; none remains attached to quarantine.
5. Fetch/decode the final quarantine snapshot only after rename. Writes acknowledged before this boundary are included.
6. Create the deterministic canonical room idempotently, then explicitly `updateRoom` with permissions derived from current DB state; idempotent create alone is insufficient to enforce permissions in all recovery states.
7. Send the selected snapshot, fetch/decode/verify canonical, complete the DB operation, then delete quarantine.
8. Only after verification may realtime auth issue a fresh identity token. Cooperative clients discard the old provider/Y.Doc and create a fresh provider; correctness never depends on their cooperation.

Verified outcomes:

- MEMBER VIEW reconnects read-only and its write does not reach canonical.
- Removed and disabled users reconnect to `4001` and cannot change canonical.
- OWNER reconnects with write.
- A cached ID token can write quarantine if access is retained, but is denied after mandatory pre-rename access clearing.
- PostgreSQL persistence always derives/fetches only `trip:<tripId>`, never quarantine.

Cooperative broadcast/reconnect may improve UX but is not the security boundary. Permission revocation through the hardened cutover is PASS. Place archive is separate: an authorized OWNER may replay a *known archived* ID after reconnect; that is a tombstone reference, not a permission-revocation failure.

### Cutover failure/recovery state machine

| Observable provider state under the Trip lock | Authority/recovery action | Auth behavior |
|---|---|---|
| canonical valid; quarantine absent | Normal. Enforce DB-derived canonical permissions. | Allowed after bootstrap checks. |
| canonical exists with accesses cleared; quarantine absent | Failure before rename. Restore permissions from current DB, or resume rename. | Wait on lock; fail closed if repair cannot finish. |
| canonical absent; quarantine valid | Failure after rename/before recreation. Quarantine is recovery source; recreate canonical. | `503 REALTIME_CUTOVER_IN_PROGRESS`; never bootstrap from SQL. |
| canonical exists but empty/invalid; quarantine valid | Failure during recreation. Reapply quarantine binary idempotently, enforce permissions and verify. | `503` until verified. |
| canonical valid; quarantine valid | Recreation/verification/cleanup pending. Reapply quarantine update idempotently because binary endpoints can be briefly stale, enforce permissions, verify, then cleanup. | Wait/repair; no token before verification. |
| canonical valid; quarantine cleanup fails after DB commit | Canonical remains authoritative; quarantine has no access and is safe garbage. Retry inline on next auth/cutover; no queue required. | May return transient `503` until deterministic repair/cleanup completes. |
| neither room exists | Normal first bootstrap may use SQL only when no cutover quarantine exists; otherwise this is unrecoverable provider loss and must alert. | Fail closed. |

Injected failures before rename, after rename, after snapshot, after empty recreation, after initialization, after verification/commit and before cleanup all recovered idempotently. A simulated crash after SQL Place deletion rolled back the DB transaction, kept Place, recovered from quarantine and recreated canonical. Provider timeout has ambiguous completion semantics, so recovery inspects resource state under the lock and follows this table rather than retrying a blind write. Deterministic quarantine naming and room/list APIs were sufficient in the spike; no DB cutover state is required.

## 10. Canonical Yjs schema usage

Keep schema v1 and the existing encoder/decoder as the only production contract. Add validation for:

- unique stable day/item IDs;
- exact continuous day indexes and item orders;
- valid calendar date and `HH:mm`;
- every `placeId` resolves to the same Trip, classified as active or archived; nonexistent/cross-Trip IDs are invalid, archived same-Trip IDs are valid tombstones;
- days match the approved Trip date-change policy;
- maximum sizes/counts established before public production.

Malformed state fails the whole DB sync transaction and is reported; it never partially materializes. Do not “repair” unknown/cross-Trip references silently in the server sync path.

## 11. Mutation helpers

Pure typed helpers own Yjs transactions and normalize affected arrays:

- `addItem(dayId, placeId, insertIndex, initial?)`: new independent item ID, verify active Place from current loaded catalog, insert and reindex; archived Place is not selectable for new items.
- `removeItem(itemId)`: remove only that itinerary occurrence; same Place may appear elsewhere.
- `reorderItem(dayId, itemId, targetIndex)`: one transaction, no duplicate/loss, normalize order.
- `moveItem(itemId, fromDayId, toDayId, targetIndex)`: one Yjs transaction across both day arrays; normalize both.
- `setDayNotes(dayId, notes)` and `setItemNotes(itemId, notes)`: trim/length validation and explicit null/removal semantics.
- `setItemStartTime(itemId, value)`: `HH:mm` or null only.

Helpers enforce local affordances, but authoritative server validation remains mandatory because clients are untrusted.

## 12. Client provider/component architecture

Keep the route page a Server Component for initial Trip/Place/access data. Introduce the smallest client island around collaborative workspace:

```text
Plan page (server)
└─ RealtimePlanBoundary (client: auth/provider/status)
   ├─ CollaborativePlanWorkspace
   ├─ existing map/place/comment components
   └─ SyncHintController
```

Reuse approved `TripHeader`, `TripTabs`, Plan layout and itinerary visuals. Provider status exposes connecting/synced/reconnecting/offline/error and disables writes unless connected, synced and `canWrite`. Error boundaries must distinguish auth loss from recoverable network failure. Do not place secrets or provider admin SDK in client bundles.

## 13. Presence design

Presence is ephemeral and minimal: user display identity plus optional selected day/item/editing field. It is never persisted, materialized, used for authorization, or required for correctness. Avoid cursor tracking unless it provides clear value in the current Plan UI. No chat/activity feed.

## 14. Sync-hint transport

Use a same-origin authenticated POST scoped by URL:

```text
POST /api/v1/trips/:tripId/itinerary-sync
body: {}
```

The path Trip ID is the only identifier. The server derives `trip:<tripId>`. The request contains no day/item order, Place ID, notes, binary update, state vector or room ID. CSRF/origin rules follow existing mutation routes. The server rechecks ACTIVE membership before fetching provider state.

## 15. Exact two-second debounce semantics

- Listen only after initial provider sync so hydration does not trigger a false cycle.
- A local Yjs update resets one trailing 2,000 ms timer per room/tab.
- Remote provider updates should also schedule a hint so at least one active client can persist shared changes; server serialization makes duplicate hints safe.
- At 2 seconds of quiet, make the normal authenticated request and await it.
- Updates arriving during an in-flight request mark the controller dirty and schedule another trailing cycle after completion.
- Do not rely on server timers after a response.
- Multiple tabs/clients may send duplicate hints; service is idempotent and serialized.

## 16. Authoritative server fetch

After authorization and lock acquisition, call `getYjsDocumentAsBinaryUpdate(derivedRoomId)`, decode with canonical schema, validate Trip/Place/date invariants, and use that exact decoded snapshot for both stored binary and relational projection. Never persist the client request body or a snapshot fetched before waiting for the lock.

## 17. Per-Trip serialization

Within `prisma.$transaction` execute:

```sql
SELECT pg_advisory_xact_lock(
  hashtext('tripshare:m4-sync'),
  hashtext(<tripId>)
)
```

Then fetch Liveblocks, validate and write. The two-key namespace prevents accidental collisions with unrelated locks; PostgreSQL hash collision still only causes safe extra serialization. Place-archive/date-change protocols must use the same key. Set explicit transaction timeout, trace lock wait/provider fetch/DB write durations and avoid any unrelated work while holding it.

Fetching outside the lock permits an older waiter to commit after a newer state and is forbidden. The observed provider latency was acceptable for v1; if production metrics show it is not, replace this only with a version/fencing design that proves no regression—never simply move the fetch earlier.

## 18. Snapshot and materialization transaction

In one transaction after validation:

1. Upsert `YjsDocument.docState` from the fetched authoritative binary.
2. Upsert each canonical `Itinerary` day by Trip/day identity.
3. Replace/synchronize `ItineraryItem` rows from normalized items using canonical item IDs where compatible with schema.
4. Delete read-model days/items absent from canonical state in FK-safe order.
5. Commit both snapshot and projection together.

For each Place ID: active same-Trip → normal item; archived same-Trip → retain item/FK to tombstone and expose only a safe “Removed place” read-model presentation; nonexistent or cross-Trip → fail the entire transaction. Do not make an archived Place active, silently drop its item, or expose its old content through normal Place catalog/detail. The Liveblocks state remains authoritative and is not rolled back; later recovery retries after invalid-state handling. Materialization must not write back to Liveblocks.

## 19. Retry behavior

One sync cycle has exactly four total attempts:

```text
attempt 1
failure → 500 ms
attempt 2
failure → 1,000 ms
attempt 3
failure → 2,000 ms
attempt 4
failure → exhaustion report
```

Retry the entire authorization/lock/fetch/validate/transaction operation so each attempt fetches current authoritative state. Do not reuse a stale binary. Yjs state is not rolled back. After exhaustion, retain a visible non-blocking “saving delayed” state, report sanitized context to the project’s error boundary/observability when available, and let a later update, reconnect, webhook or explicit retry start a new four-attempt cycle. Unit tests use fake timers.

## 20. Reconnect and catch-up

On reconnect:

1. Obtain fresh auth derived from current DB.
2. Join only after room bootstrap.
3. Wait for Yjs provider sync/convergence.
4. Recompute `canWrite` and discard stale editing affordances if false.
5. Send a payload-free catch-up hint after sync even if there was no new local edit.

Never hydrate Liveblocks from SQL during a normal reconnect. SQL is the fallback snapshot only for a room/document that has never acquired canonical live state.

## 21. Browser close before debounce

If the update reached Liveblocks before close, collaborative state remains authoritative but the two-second HTTP hint may never fire, leaving PostgreSQL temporarily stale. A reconnect/catch-up hint resolves it later. If no client returns, only the recovery webhook in section 22 gives timely eventual materialization. No browser mechanism can guarantee delivery of an update that never reached the provider before process termination.

Cutover edit-loss boundary is now verified:

1. Updates acknowledged in canonical before rename and present in the post-rename quarantine snapshot are preserved.
2. Updates racing access-clear/rename are preserved only if accepted into that final quarantine snapshot.
3. Updates made locally after the socket receives `4006` cannot reach quarantine. When an authorized OWNER reconnects to the recreated canonical room, buffered updates were observed both replaying and not replaying across spike runs; preservation is not guaranteed. A revoked MEMBER cannot replay them.
4. New updates after an authorized reconnect reach canonical normally.

Security outranks replay. Cooperative UI must immediately enter a blocking “Reconnecting to the latest plan…” state, disable editing, destroy the old provider/Y.Doc on `4006`, obtain fresh auth and mount a new provider. If local unacknowledged edits existed, show a retry/reload warning rather than claiming they were saved.

## 22. Webhook recovery decision

Recommendation: **include `YDocUpdated` as delayed recovery**, not as the primary trigger. Liveblocks throttles this event (roughly minute-scale), so it cannot meet two seconds, but it materially covers browser-close-before-debounce and silent client loss without a queue/worker.

Webhook responsibility is only: verify raw body/signature with `WebhookHandler`, accept `ydocUpdated`, parse/validate deterministic `trip:<tripId>`, and invoke the same serialized sync service. It must not trust an editable payload. Duplicate/out-of-order events are harmless because the service fetches current state after acquiring the lock. Invalid signature returns rejection and logs no secret/body.

Manual setup during M4: create the endpoint in the Liveblocks test/development dashboard and place its signing secret in ignored env. The spike verified SDK signature logic locally, not end-to-end provider delivery.

## 23. C07 authoritative Place archive — D-M4-03 APPROVED

The former invariant “after successful DELETE, canonical Yjs can never contain that Place ID again” is superseded. The approved invariant is: **after successful DELETE, the Place ID remains as a non-reusable tombstone; it is no longer active, selectable or editable, while stale/historical Yjs references remain referentially valid and cannot resurrect it.** Normal UX/API still calls the action Delete Place.

Production `deletePlace()` protocol:

1. Resolve the current active Place under the requested Trip and authorize its Plan write. Archived Place is not an active resource (`404 PLACE_NOT_FOUND`).
2. Use the same per-Trip advisory transaction lock as the materializer; fetch and decode authoritative Yjs only after acquiring it. Treat that snapshot as the current-reference decision boundary, not a stale SQL projection or client payload.
3. If current authoritative itinerary references the Place, return `409 PLACE_IN_USE`; client removes the occurrence through Yjs before retry. DELETE itself never mutates Yjs.
4. Otherwise set `Place.archivedAt = now()` in the transaction; do not physical-delete Place, Comments or historical User relations. A concurrent authorized update accepted after the checked snapshot may later reintroduce the archived ID; that is a valid tombstone, not a reason to resurrect it.
5. Normal Place queries, catalog, detail and PATCH exclude archived rows. Fresh add-item controls cannot select them. No v1 restore/unarchive; new real-world duplicate gets a new Place ID.
6. On later sync, active same-Trip ID materializes normally; archived same-Trip ID materializes as a known tombstone with safe “Removed place” presentation; nonexistent/cross-Trip ID invalidates the whole sync. Never silently convert archived to active.

Keep `ItineraryItem.placeId onDelete: Restrict` for accidental physical deletion and Trip cascade ordering, not as the final C07 check. Trip deletion may physically cascade both active and archived Places after removing the itinerary projection. Do **not** use strict room cutover as a proof that future archived IDs cannot enter Yjs; its verified role is permission revocation, fail-closed reconnect and crash recovery.

The spike's old hard-delete failure remains factual: after cutover, an authorized OWNER could replay the deleted ID. D-M4-03 changes the persisted model so that ID remains a known tombstone. It does not make Liveblocks validate arbitrary Place semantics; unknown and cross-Trip IDs are still rejected by server materialization.

## 24. Trip date-change interaction with Yjs days

**D-M4-02 APPROVED.** Trip PATCH and Yjs use this locked policy:

- Same duration shifted to new dates: preserve day IDs/items/notes by day index and update only calendar dates in one authoritative Yjs transaction.
- Extend at start: prepend empty canonical days with new stable IDs; retain existing IDs/content.
- Extend at end: append empty canonical days with new stable IDs.
- Shrink: boundary days may be dropped only when they contain no items and no meaningful notes; otherwise return conflict and require the OWNER to move/clear content.
- All retained day IDs stay stable and resulting `dayIndex` is continuous from 1.
- Date mutation is OWNER-only and uses the shared per-Trip PostgreSQL advisory serialization lock. Under that lock, verify ACTIVE actor/OWNER membership and SQL/Yjs baseline, then write a server-only pending date-change intent to Liveblocks room metadata **before** mutating authoritative Yjs. Update Yjs/Liveblocks **first**, verify its target transformation, then update PostgreSQL Trip dates/read model **second**; never write SQL dates first and push them into Liveblocks. Return success only after SQL/Yjs convergence and intent cleanup. If Yjs fails, SQL stays unchanged. If Yjs succeeds but SQL fails/crashes, do not roll back Yjs: report `DATE_CHANGE_SYNC_PENDING` (or equivalent), and allow temporary “Syncing changes…” UI. Normal reconnect never overwrites newer Yjs with stale SQL. Bounded temporary divergence is approved; only a valid server-created intent permits SQL repair from Yjs. No distributed transaction or new PostgreSQL coordination schema is required.
- Same-duration shift and range extension use advisory serialization only, without room cutover. For destructive shrink, use the verified room-cutover mechanism as a **short consistency barrier**, not a permission change: disconnect active writers, validate the final authoritative quarantine snapshot, reject nonempty/meaningful-notes removed days without changing dates, transform the allowed snapshot, recreate canonical with the same current DB-derived permissions, then converge SQL. Do not use cutover as a generic date-mutation mechanism. Strict cutover remains required for permission lifecycle/revocation, including planMode access changes, member removal/leave, and User BANNED/DELETED.

Pending intent is a narrow M4 exception in Liveblocks room metadata, written/updated/cleared only through server/admin APIs. Use SDK-supported primitive/string metadata, encoding the minimal version, random operation ID, OWNER actor ID, from/to date bounds, operation kind (`SHIFT`, `EXTEND_START`, `EXTEND_END`, `SHRINK`), phase (`PREPARED` or `YJS_APPLIED`) and creation time. It is transient authorization/recovery proof, not Trip business data, public data, client state or history; do not use TTL for correctness. Verify actor was OWNER at creation, baseline matches, target obeys D-M4-02, transformation and operation ID match exactly. Client mutation helpers must not expose Trip/day dates or day topology; arbitrary authorized Yjs calendar edits without an intent are invalid.

Focused provider test on `@liveblocks/node` 3.24.2 confirmed room metadata values are limited to 256 characters. A compact JSON string with short keys fits this limit; the server must reject oversized values rather than truncate. `updateRoomId` preserved this value on quarantine, server-side copy to recreated canonical worked, and setting the metadata key to `null` removed it. This provider test is evidence for metadata transport only, not a production date-change pass.

| Intent / SQL / Yjs calendar state under Trip lock | Recovery action |
|---|---|
| No intent; SQL = Yjs | Normal. |
| No intent; SQL ≠ Yjs | Fail closed as `UNAUTHORIZED_DATE_STATE`; never repair SQL from Yjs mismatch alone. |
| Valid intent; SQL = from; Yjs = to | Resume after Yjs write: materialize/repair PostgreSQL to target, verify, clear intent. |
| Valid intent; SQL = from; Yjs = from | Resume before Yjs write: idempotently apply exact approved target, update SQL, verify, clear intent. |
| Valid intent; SQL = to; Yjs = to | Converged; clear stale intent idempotently. |
| Forged/stale intent or any other combination | Fail closed; do not guess or repair arbitrary data. |

For shrink, first clear access and rename canonical → quarantine to fence active writers, then persist the server-only intent on quarantine **before** destructive transformation. This avoids a PREPARED-intent window in which a MEMBER could fabricate the target calendar before the barrier. A crash before intent creation leaves the unchanged, access-cleared quarantine recoverable without date repair. The provider test proves `updateRoomId` preserves preexisting metadata; recreation must explicitly copy verified quarantine metadata to canonical before recovery/cleanup. Keep current DB-derived permissions unchanged by shrink. Test OWNER-only intent creation, MEMBER denial, crashes before/after Yjs and after SQL, mismatch without intent, forged/stale operation ID, metadata survival/copy, cleanup and idempotent retry.
- First M4 bootstrap of an empty M2 document creates one day per current Trip calendar date.

## 25. planMode/member removal/User disable propagation

Every lifecycle operation must update PostgreSQL and provider permissions deliberately:

- `EDIT → VIEW`: OWNER stays write; all active MEMBERS become read-only.
- `VIEW → EDIT`: active MEMBERS regain write.
- Remove/leave: delete membership then remove room access.
- User DELETED/BANNED: deny auth and remove access from every affected active room as part of lifecycle orchestration.

Cross-system calls are not transactionally atomic. Each lifecycle mutation must use the section 9 lock/cutover state machine: hold the DB transaction lock, clear provider access, rename/disconnect, capture the boundary snapshot, apply DB state, recreate canonical with permissions derived from the transaction state, verify, commit, then cleanup. A failure before DB commit rolls SQL back and recovery rebuilds canonical from access-cleared quarantine using current DB permissions. Broadcast is optional UX only.

## 26. Expected files/modules

Likely additions/changes during production implementation:

```text
.env.example
package.json
pnpm-lock.yaml
prisma/schema.prisma
prisma/migrations/<next_timestamp>_place_archive/migration.sql
src/lib/liveblocks/server.ts
src/domain/plan/yjs-document.ts
src/domain/plan/yjs-mutations.ts
src/domain/plan/materialization.ts
src/services/realtime-service.ts
src/services/itinerary-sync-service.ts
src/services/place-service.ts
src/services/trip-service.ts
src/services/member-service.ts
src/services/auth-service.ts (only lifecycle propagation if current boundary requires it)
src/app/api/v1/trips/[tripId]/realtime-auth/route.ts
src/app/api/v1/trips/[tripId]/itinerary-sync/route.ts
src/app/api/v1/liveblocks/webhook/route.ts
src/components/plan/realtime-plan-boundary.tsx
src/components/plan/collaborative-plan-workspace.tsx
src/components/plan/sync-hint-controller.tsx
src/app/trips/[tripId]/plan/page.tsx
src/test/unit/*plan/realtime*
src/test/integration/*itinerary-sync*
src/test/provider/liveblocks-m4-spike.provider.test.ts
src/test/provider/liveblocks-m4-cutover.provider.test.ts
src/test/e2e/*realtime-plan*
vitest.liveblocks.config.mts
```

Names may be normalized to existing kebab-case conventions. Do not scaffold unused files or refactor unrelated UI.

## 27. Database migration decision

M4 **requires** a new migration `004_place_archive` adding nullable `Place.archivedAt DateTime?`, default null for existing active rows. Evaluate active-query indexes from actual query plans; add only a needed index. Existing migrations 001–003 remain immutable. This plan does not create the migration.

The verified permission cutover needs no DB coordination migration. Deterministic quarantine ID, existing per-Trip advisory lock, room resource existence and Liveblocks room/list APIs recovered injected states. Do not add `roomGeneration`, `cutoverId`, `realtimeState`, fencing version or repair columns. No Place status enum, archive history, restore table, worker or separate tombstone table.

## 28. Unit tests

- Every mutation helper, stable IDs, same/cross-day reorder and no duplicate/loss.
- Notes/startTime null/format/length behavior.
- Canonical decode validation distinguishing active vs archived same-Trip Place, missing ID and cross-Trip ID; archived cannot be selected for a new item.
- Permission mapping truth table.
- Debounce dirty/in-flight behavior with fake timers.
- Retry exactly four calls and delays 500/1000/2000 ms; exhaustion and later new cycle.
- Webhook room ID parser and event allowlist.
- Materialization normalized projection including stable tombstone/removed-place state without resurrection.
- Approved Trip date-change transformations/conflicts.

## 29. PostgreSQL integration tests

- Advisory lock serializes same Trip and does not unnecessarily serialize distinct Trips except safe hash collision.
- Fetch occurs after lock; failure injection proves an older snapshot cannot commit last.
- Snapshot/projection atomic rollback at each write stage.
- DELETE archives row rather than deleting it; active-only list/detail/PATCH behavior, current authoritative reference returns `409 PLACE_IN_USE`, Comments and User relations survive, archived ID is not reused.
- Archived same-Trip Place remains a valid FK when stale Yjs reference reappears; missing/cross-Trip Place rejects entire sync.
- Trip deletion physically cascades active and archived Places/Comments after itinerary projection removal.
- Concurrent duplicate hints converge to one final current projection.
- Permission cutover versus concurrent sync/write, DB rollback after rename and deterministic quarantine recovery.
- C07 regression proving old hard-delete lifetime invariant is not accidentally asserted as the new contract; archive and materialization follow D-M4-03.
- Trip date transaction consistency.
- Provider failure after DB lifecycle change is visible/repairable and cannot grant new auth.

Use dedicated `tripshare_test`; never reset development/production DB.

## 30. Real Liveblocks provider tests

Retain the isolated suite and add only when production design exists:

- private room create/upsert, binary initialize/fetch/update/convergence;
- OWNER write, MEMBER EDIT write, MEMBER VIEW read-only, unauthorized deny;
- active downgrade/removal exact observations;
- two provider connections converge;
- auth waits for idempotent bootstrap;
- newer live state is never overwritten by SQL;
- webhook delivery smoke in configured test project;
- `updateRoomId` code `4006`, old room ID retention and deterministic recreation;
- cached-token quarantine attack with retained access and denial after pre-rename access clear;
- VIEW/removal/disabled cutover, auth gap `503`, crash recovery and quarantine cleanup;
- stale archived Place ID replay does not resurrect Place; canonical may contain archived same-Trip ID without dangling FK; fresh UI cannot select archived Place;
- test room names randomized and always best-effort cleaned.

Provider suite is explicit (`pnpm test:provider:liveblocks`), not silently part of secret-free unit tests.

## 31. Two-browser Playwright scenarios

- OWNER and MEMBER EDIT add/reorder concurrently and converge without duplicate/loss.
- Cross-day move versus notes edit converges.
- MEMBER VIEW sees updates but controls are disabled and writes rejected.
- EDIT→VIEW/removal while both browsers stay open follows the approved strict protocol.
- Offline/reconnect merges and triggers catch-up persistence.
- Close before debounce; webhook or later reconnect catches SQL up.
- DB failure shows delayed-saving status while collaboration continues, then retry/later cycle catches up.
- Remove Place from itinerary → Delete Place → normal list no longer shows it; later stale reference renders safe “Removed place”, with no restore/unarchive control.
- Responsive desktop/mobile workspace, keyboard drag alternatives/focus and no hydration errors.

## 32. Failure injection

Inject failures at room create, initial binary send, auth issuance, provider fetch, decode/validation, snapshot upsert, day write, item write, commit, webhook verification, permission update, cutover rename/create/delete and client hint attempts. Assert:

- no partial DB projection;
- no stale SQL overwrite of live state;
- no secret/binary logged;
- retry fetches fresh state;
- bootstrap/cutover can resume idempotently;
- Yjs edits remain available when only DB persistence fails;
- auth never bootstraps from SQL while quarantine exists;
- cached tokens cannot enter access-cleared quarantine;
- no production Place DELETE path reports success unless the current authoritative-reference check and archive transaction complete; stale tombstone replay never resurrects Place.

## 33. Implementation slice order

1. Add `004_place_archive`, active-only Place queries and archive service contract; keep migrations 001–003 immutable.
2. Extract Liveblocks server config and preserve both provider spike suites.
3. Implement normal room bootstrap + realtime auth + permission mapping.
4. Implement the verified deterministic quarantine state machine and fail-closed auth.
5. Implement typed Yjs mutation/date helpers and client provider/status shell.
6. Connect collaborative actions to the existing Plan UI and minimal presence.
7. Implement payload-free hint, advisory lock, authoritative fetch, four-state Place validation and atomic materialization with tombstone projection.
8. Add retry/reconnect/catch-up and signed delayed webhook recovery.
9. Integrate permission/member/User lifecycle cutover, approved date policy and D-M4-03 authoritative-reference guard/archive semantics.
10. Run full provider, PostgreSQL, two-browser and regression gates; update docs with production evidence.

## 34. M4 exit gate

M4 passes only when:

- strict active revocation/removal uses the verified access-clear + rename cutover and passes cached-token/stale-client scenarios;
- current authoritative Place reference blocks archive with `409 PLACE_IN_USE`; successful DELETE archives row, future same-Trip archived references remain safe tombstones without resurrection, unknown/cross-Trip references still fail;
- two-client mutations converge and VIEW cannot write;
- authoritative binary persists and materializes atomically after 2-second hints;
- retries/reconnect/browser-close recovery pass;
- bootstrap never overwrites newer live state;
- D-M4-02 date behavior is implemented exactly and tested;
- no REST ItineraryItem mutation exists;
- format, lint, typecheck, unit, PostgreSQL integration, real provider, build, two-browser Playwright and diff check all pass.

## 35. Remaining risks

- Provider room user-access lists have service limits; membership scale must remain within the chosen Liveblocks plan/API limits or permission representation must change.
- Cross-system DB/provider lifecycle operations require repair because no distributed transaction exists.
- Room cutover may discard or later replay unacknowledged authorized edits; UI must replace the old provider and communicate uncertainty.
- Binary fetch for an old ID may be briefly stale after rename; room resource existence and quarantine-first recovery are mandatory.
- Cached ID tokens can access quarantine unless every access entry is removed before rename.
- Serverless concurrency/timeouts can lengthen lock transactions; observe before changing correctness boundary.
- Authorized clients can submit canonical-shaped archived Place IDs (valid tombstones) or arbitrary nonexistent/cross-Trip IDs (invalid); Liveblocks cannot enforce SQL semantics, so materialization must classify and reject the latter atomically.
- Webhook is delayed and at-least-once-like recovery, not a two-second guarantee.
- Provider outages keep collaborative/live state unavailable even though SQL read model remains readable.

## 36. Approved decisions and implementation readiness

### D-M4-01 — APPROVED, technical result split

Strict authoritative room cutover is approved. The hardened access-clear + deterministic quarantine protocol is **PASS for active permission revocation and crash recovery**, but **FAIL for the superseded hard-delete lifetime invariant**. No DB coordination migration is needed for the passing part. It is not used to forbid archived IDs in Yjs.

### D-M4-02 — APPROVED

Preserve/extend/reject-nonempty-shrink semantics in section 24 are locked. This is no longer a planning blocker.

### D-M4-03 — APPROVED: Place tombstone / soft delete

Normal DELETE archives an unreferenced active Place through `archivedAt`; it does not mutate Yjs, delete Comments, restore/reuse the ID or expose the archived row in normal catalog/detail/PATCH. Current authoritative reference returns `409 PLACE_IN_USE`. Later archived same-Trip references remain valid tombstones and render safely; nonexistent/cross-Trip references remain invalid. `004_place_archive` is applied locally. Strict room cutover remains required for permission lifecycle; destructive date shrink reuses it only as a short consistency barrier. Production implementation, automated tests and TEST-project dashboard webhook delivery/recovery smoke are complete locally.

## 37. Production implementation evidence (2026-10-01)

- Plan room bootstrap moved out of the React Server Component render: the realtime-auth route serializes bootstrap and sync, reads back canonical Yjs and validated room metadata, and issues an identity token only after readiness. The client preflights that route before entering the Liveblocks room, avoiding the provider's initial authentication timeout while keeping reconnect authorization fresh. This fixed the observed stale/memoized room-404 in the Server Component lifecycle without bootstrapping from stale SQL or weakening fail-closed auth.
- Production paths implement deterministic quarantine cutover for planMode/member/account permission changes, OWNER-only server-written compact date intents with Yjs-first SQL repair, authoritative Place archive guards and tombstone-aware materialization, `{}`-only sync hints with four fresh-fetch attempts, and signed `ydocUpdated` recovery. The Plan UI supports item add/remove/reorder/move, notes/startTime, presence and connection/sync state; Comments remain independent.
- Verified locally: frozen install, Prisma generate, format, lint, typecheck, 54 unit tests, 40 PostgreSQL integration tests, 15 real-provider tests, production build, 6 Playwright tests (including two browser contexts), and `git diff --check`. Migration 004 status was confirmed current for both test and dev databases; neither was reset during this continuation.
- Liveblocks TEST external smoke (2026-10-03, Asia/Saigon): a normal collaborative Plan edit produced a real `ydocUpdated` POST through ngrok to `/api/v1/liveblocks/webhook`; the route returned HTTP `204` at 01:29:50 +07:00. The route verifies the raw signed request before returning `204`, so signature verification passed; no signature or secret was inspected or logged.
- Browser-close recovery used a separate Trip in `tripshare_test`: a valid Day 1 notes edit reached authoritative Liveblocks Yjs in 598 ms, PostgreSQL was still stale at 606 ms, and the browser closed at 630 ms, before the two-second hint. Zero post-edit sync-hint requests were observed; Plan was not reopened and no manual sync or DB mutation was used. A real `ydocUpdated` POST arrived at 01:30:57 +07:00 and returned `204`; the webhook route invoked the shared authoritative sync service. Read-only checks then showed all three PostgreSQL itinerary days matching the three current Liveblocks days. The same room also had an earlier `ydocUpdated` POST at 01:29:57 +07:00 returning `204`; the two deliveries left exactly three day rows. This demonstrates safe repeated/delayed delivery for this scenario, not replay of an identical signed payload.
- Final regression (2026-10-03): format, lint, typecheck, 54/54 unit, 40/40 PostgreSQL integration, 15/15 real-provider, production build, 6/6 Playwright, `git diff --check` and a credential-pattern scan of tracked/unignored files passed. The first integration run overlapped with the running webhook server and one snapshot-byte assertion raced a legitimate webhook projection; rerunning with the dev server stopped passed 40/40. No production code fix was required. The test server was temporarily stopped to isolate regression from webhook writes, then restarted; localhost and the public tunnel both returned HTTP `200` on `/login`. M4 exit gate passed; M5 was not started. Separate deployment-environment webhook setup remains operational work, not TEST-project evidence.
