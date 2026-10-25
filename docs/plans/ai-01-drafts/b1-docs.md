# AI-01-B1 docs draft (for O2)

Text for the Orchestrator to merge in O2. B1 does not edit `docs/03` or `docs/05` itself (contract shared header).

## 1. `docs/03-api-routes.md`

### 1a. New section

Insert after the section `## \`POST /api/v1/public-plans/:publicPlanId/clone\`` (after its closing line "Plan không tồn tại hoặc đang `UNPUBLISHED` đều trả `404 PUBLIC_PLAN_NOT_FOUND`." and before the `---` that precedes `# 12. Route summary`):

````markdown
---

## `POST /api/v1/plan-drafts/trips`

AI-01: tạo private Trip mới từ bản nháp (`PlanDraftDto.snapshot`) mà client nhận từ `POST /api/v1/plan-drafts`. Server không lưu bản nháp, nên client gửi lại snapshot và server kiểm lại toàn bộ.

**Permission:** authenticated user có `User.status = ACTIVE`; same-origin (`403 INVALID_ORIGIN`).

**Rate limit:** `RATE_LIMITS.planDraftCreate`, 20 request/giờ/user, đếm sau khi xác thực và trước khi đọc body.

**Request:** `createTripFromDraftSchema` (`src/modules/community/domain/plan-draft.ts`), strict.

```json
{
  "title": "3 ngày ở Đà Lạt",
  "destination": "Đà Lạt",
  "snapshot": { "schemaVersion": 1, "notes": "…", "places": [], "days": [] },
  "startDate": "2026-06-10",
  "name": "Đà Lạt với nhóm",
  "currency": "VND"
}
```

`title` (1–160) và `destination` (1–120) bắt buộc. `startDate` bắt buộc; `name` optional, mặc định `title`; `currency` optional, mặc định `VND`. `snapshot` theo `planDraftSnapshotSchema`: `publicPlanSnapshotV1Schema` + 1–7 ngày đánh số 1..N, ≤ 60 place với key duy nhất, ≤ 8 item mỗi ngày đánh `order` 0..n-1, mỗi `placeKey` phải có trong `places`, giới hạn độ dài name/address/category và notes (trip ≤ 4000, ngày ≤ 500, item ≤ 1000). Một ngày có `items` rỗng là hợp lệ. Server tính `endDate = startDate + (số ngày - 1)`.

Trip được tạo atomically giống clone (Trip `planMode = EDIT`, OWNER TripMember, Place/Itinerary/ItineraryItem IDs mới, YjsDocument khớp read model, `notes` toàn trip vào Yjs `root.notes`), nhưng `description = null`, `coverKey = null` (marble) và không có `sourcePublicPlanId`/`sourceAuthorId`/`sourceAuthorNameSnapshot`. Trip không giữ liên kết nào tới bản nháp.

**Response:** `201 Created`, cùng hình dạng với `POST /api/v1/trips` (Trip DTO, `currentUserRole = "OWNER"`, `attribution = null`).

**Errors:** `400 VALIDATION_ERROR` / `400 INVALID_JSON`, `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 INVALID_ORIGIN`, `413 REQUEST_TOO_LARGE` (body > 16 KB, giới hạn chung của `parseJsonBody`), `429 RATE_LIMITED` (có `Retry-After`). Lỗi validation không ghi gì vào database.
````

If the Orchestrator raises the body limit for this route (B1 handoff decision request), replace "`413 REQUEST_TOO_LARGE` (body > 16 KB, giới hạn chung của `parseJsonBody`)" with the new limit.

### 1b. Route summary

In `# 12. Route summary` → `## Community`, add one row after the clone row (B2 adds its own `POST /api/v1/plan-drafts` row):

```markdown
| POST   | `/api/v1/plan-drafts/trips`                | Authenticated ACTIVE user; same-origin |
```

## 2. `docs/05-services.md`

### 2a. Module table (`## Vị trí trong code (REF-01)`)

Replace the `community` row with (B2 adds its own files to the same row):

```markdown
| `community` | `public-plan-service`, `clone-plan-service`, `snapshot-trip`, `plan-draft-trip-service` |
```

### 2b. New section

Insert after `# 20. clonePlanService` (before the `---` that precedes `# 21. Transaction boundaries`). Number it as the Orchestrator sees fit (e.g. `# 20.1`):

````markdown
---

# 20.1 snapshot-trip và planDraftTripService (AI-01)

`createTripFromSnapshot(transaction, { userId, snapshot, startDate, name, description, destination, currency, coverKey, attribution | null })` (`community/server/snapshot-trip.ts`) là phần ghi dùng chung, tách nguyên văn từ `clonePublicPlan`. Nó chạy trong transaction của caller và không kiểm quyền; caller khóa và kiểm actor (và source) trước.

```text
compute endDate = startDate + (snapshot.days.length - 1)
→ allocate new Place/Itinerary/ItineraryItem IDs
→ create Trip (planMode EDIT, createdBy = userId, source* từ attribution hoặc null)
→ create OWNER TripMember
→ create Places
→ create Itinerary + items cho từng ngày (kể cả ngày rỗng)
→ create YjsDocument từ cùng Plan state
```

`clonePublicPlan` giữ nguyên thứ tự khóa (`User` theo `id` rồi `PublicPlan`), validation, lỗi và `CloneTripDto`; nó gọi hàm trên với attribution của source. `durationDays` của source luôn bằng `snapshot.days.length` vì `validateSnapshot` đã kiểm.

`createTripFromDraft(userId, input)` (`community/server/plan-draft-trip-service.ts`):

```text
transaction (timeout 30 s):
  lock User row FOR UPDATE → 401 AUTH_REQUIRED nếu không có, 403 ACCOUNT_DISABLED nếu không ACTIVE
  → createTripFromSnapshot(name = input.name ?? input.title, description null, coverKey null, attribution null)
  → đọc lại Trip trong cùng transaction → Trip DTO như createTrip()
```

Input đã qua `createTripFromDraftSchema`. Service không gọi AI hay Photon và không lưu bản nháp.
````

### 2c. Transaction boundaries (`# 21`)

After `## Clone PublicPlan`, add:

````markdown
## Create Trip from plan draft (AI-01)

Cùng tập record với clone, trong một transaction, không có attribution:

```text
new Trip
+ OWNER TripMember
+ Places / itinerary read model
+ initialized YjsDocument
```
````

### 2d. Service summary (`# 28`)

Add after the `clonePlanService` row:

```markdown
| `planDraftTripService` | tạo private Trip từ snapshot bản nháp AI (dùng chung `snapshot-trip` với clone) | ✅ |
```

### 2e. Testing strategy (`# 26`, integration list)

Add `createTripFromDraft()` after `clonePublicPlan()`.
