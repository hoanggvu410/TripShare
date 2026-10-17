# REF-01 — Modular monolith refactor plan

- Task family: REF-01 (post-M8 maintenance; **not** M9)
- Baseline: `main` @ `b1f750a` (`feat(ui): refresh trip overview, navigation, palette and brand`)
- Status: **R9 PASS WITH NOTES (2026-10-17)**
- Owner: Orchestrator (single sequential branch `refactor/ref-01-modules`)

## 1. Mục tiêu và phạm vi

Chuyển codebase từ chia theo layer (`app/ components/ domain/ services/ lib/`) sang **modular monolith**: mỗi module nghiệp vụ gom domain, server logic và UI của nó vào một thư mục, chỉ lộ ra public API, và ranh giới import được ESLint kiểm soát.

**Pure refactor — không đổi hành vi.** Nằm ngoài phạm vi:

- Prisma schema/migrations, API routes/URL, request/response/error envelopes, DTO shape;
- auth/permission/privacy/realtime semantics;
- UI visual/copy (để dành cho giai đoạn UI sau refactor);
- dependency mới trong `package.json`;
- bất kỳ hạng mục M9/M10.

Mọi bước chỉ được: di chuyển file (`git mv`), sửa đường dẫn import, thêm file entrypoint `server.ts` (và `identity/session.ts`) re-export, tách file khi cần cắt vòng phụ thuộc (không đổi logic), và cập nhật config/docs nêu rõ trong contract.

## 2. Hiện trạng (inventory tại `b1f750a`)

| Vị trí | Nội dung | Vấn đề |
|---|---|---|
| `src/app/` | 15 nhóm page + 29 route handler `api/v1` | Bắt buộc theo Next; route mỏng, chỉ `trips/[tripId]/plan-mode/route.ts` gọi Prisma trực tiếp |
| `src/services/` | 20 file phẳng, ~3.2k dòng | Không thấy được domain nào sở hữu file nào |
| `src/domain/{trip,plan,expense,public-plan}` | logic thuần, DTO, validation | Thiếu identity; tách khỏi service/UI cùng domain |
| `src/components/{auth,community,expenses,members,plan,publication,trips,layout,ui}` | UI | `trips/` 20 file trộn directory + overview + management |
| `src/lib/` | db, env, http, liveblocks, auth, utils, format-money | Hạ tầng dùng chung lẫn logic identity (`lib/auth`, `lib/http/auth.ts` gọi `auth-service`) |
| `src/mocks/` | 6 file mock | **Được import từ component production** (`member-management.tsx`, `trip-overview-cards.tsx`, `plan-workspace.tsx`) |
| `src/test/{unit,integration,e2e,provider}` | test tập trung | Test component lại colocated → không nhất quán |

### Đồ thị phụ thuộc service hiện tại (rút gọn)

```text
auth-service         → email-service, permission-cutover-service
member-service       → auth-service, trip-service, permission-cutover-service
trip-service         → trip-currency-guard, permission-cutover-service, domain/plan/yjs-document
permission-cutover   → realtime-lock, realtime-service, yjs-document, liveblocks
date-change-service  → date-intent, plan-materialization, realtime-*, trip-currency-guard, domain/trip/*
itinerary-sync       → date-change, date-intent, plan-access, plan-materialization, realtime-*
public-plan-service  → itinerary-sync-service, yjs-document
clone-plan-service   → domain/plan/yjs-document, domain/trip/calendar-date
```

**Phát hiện quan trọng:** nhân realtime (Yjs document schema + Liveblocks room + lock + permission cutover) đang được dùng bởi identity (xóa/ban account), trips (tạo Trip, đổi member) và planning. Nếu đặt nó trong module planning thì sinh vòng `identity → planning → trips → identity`. Xem D1.

## 3. Quyết định cần chốt

### D1 — Tách nhân realtime thành module `collaboration` — **APPROVED**

Năm module nghiệp vụ đã được duyệt giữ nguyên; thêm **một module nền** `collaboration` chứa phần realtime dùng chung. Không có logic mới, chỉ tách vị trí để đồ thị không vòng. Phương án thay thế (đặt vào `shared/`) không khuyến nghị vì cutover chứa business rule về permission.

### D2 — Ba layer mỗi module là đủ — **APPROVED**

Ba layer `domain / server / ui` là đủ cho quy mô hiện tại (~3.2k dòng service) và tuân thủ quyết định đã khóa "function-based services gọi Prisma trực tiếp, không repository layer". Thêm repository/use-case/adapter sẽ nhân đôi số file mà không tăng khả năng test (integration test đã chạy trên PostgreSQL thật). Bên trong một layer được phép có thư mục con khi lớn lên (ví dụ `planning/server/realtime-sync/`), không cần layer mới.

### D3 — Entrypoint mỗi module — **APPROVED, amended in R4**

Ban đầu: `index.ts` (client-safe) + `server.ts` (`import "server-only"`).

**Amendment (R4, bằng chứng build):** `next build` thất bại — client boundary `app/trips/[tripId]/error.tsx` import một component qua `trips/index.ts`, barrel kéo `trip-overview-data → expenses/domain/money → @/generated/prisma/client` vào browser chunk (`node:module`). Client barrel làm mất tính chọn lọc của import. Vì vậy:

- **Không có `index.ts`.** `domain/` và `ui/` được import theo đường dẫn file (`@/modules/trips/ui/trip-header`).
- **`server.ts` là cửa duy nhất vào `server/`** từ ngoài module; chỉ re-export các file thực sự được dùng từ bên ngoài.
- **`identity/session.ts`** (thêm ở R3): `current-user` + `request-auth` phụ thuộc NextAuth/Next runtime; tách khỏi `identity/server.ts` để service (`auth-service`) vẫn import được trong integration test Node (trước đó 5 file integration lỗi `Cannot find module next/server`). Chỉ `src/app` dùng `session`.

### D4 — Code chết phát hiện khi inventory — **APPROVED: xóa ở R0b**

Không file nào ngoài test import các file sau:

| File | Phụ thuộc mock |
|---|---|
| `components/members/member-management.tsx` (+ `.test.tsx`) | `mocks/trip-members` |
| `components/trips/trip-overview-cards.tsx` | `mocks/trip-overview` |
| `components/plan/plan-workspace.tsx` | `mocks/trip-plan` |

Khuyến nghị: **xóa trong REF-01 ở một commit riêng** (R0b) trước khi di chuyển, cùng các file `src/mocks/*` không còn người dùng. Xóa code không được import không đổi hành vi runtime, và tránh phải di chuyển rồi duy trì code không dùng. Phương án thay thế: giữ nguyên và chuyển theo module, để giai đoạn UI quyết định.

`mocks/ui-preview` (dùng bởi `app/ui-kit/page.tsx`) và các mock còn được ui-kit dùng → `shared/ui/__fixtures__/`.

## 4. Cấu trúc đích

```text
src/
  app/                         # Next routing; page/route gọi module public API
    trips/[tripId]/_components/{overview,management}/   # tầng composition (ghép UI nhiều module)
  auth.ts                      # NextAuth config (giữ vị trí, import từ identity)
  modules/
    collaboration/ { domain/ server/ server.ts }
    identity/  { domain/ server/ ui/ server.ts session.ts }
    trips/     { domain/ server/ ui/{directory,management,members}/ + file ở gốc (trip-header, trip-tabs, summary-card, …) server.ts }
    expenses/  { domain/ server/ ui/ server.ts }
    planning/  { domain/ server/ ui/ server.ts }
    community/ { domain/ server/ ui/{explore,detail,publication}/ server.ts }
  shared/
    db/  env/  http/  calendar/  money/  utils.ts
    ui/          # primitives: button, card, dialog, input, sheet, badge, avatar, sonner
    layout/      # global-navbar, brand, page-container, expense-trip-picker
  generated/prisma/            # giữ nguyên (generated)
  test/{integration,e2e,provider}/   # giữ nguyên; unit test chuyển về module
  types/next-auth.d.ts         # giữ nguyên
```

### Hướng phụ thuộc cho phép (acyclic)

```text
shared ← collaboration ← identity ← trips ← { expenses, planning } ← community
                                              planning ← community
app/ (gồm app/**/_components) → mọi module (server qua server.ts / identity/session.ts; domain/ui theo đường dẫn)
module X → chỉ module xếp thấp hơn X, ở MỌI tầng: domain/, server/, ui/ và entrypoint ở gốc module (server.ts, session.ts); kể cả `import type`
```

Thứ hạng: `collaboration` < `identity` < `trips` < `expenses`, `planning` < `community`. `expenses` và `planning` cùng hạng nên không import lẫn nhau.

**Tầng composition:** `src/app/**/_components/` (private folder của Next, không tham gia routing) là nơi duy nhất được ghép UI của nhiều module. Chỉ file thực sự ghép UI của nhiều module mới đặt ở đây; file chỉ thuộc một module ở lại `ui/` của module đó. Hiện tại: `src/app/trips/[tripId]/_components/overview/*` (Trip Overview dùng dữ liệu expenses/planning) và `src/app/trips/[tripId]/_components/management/trip-management-dialog.tsx` (nhúng `PublicationManagement` của community).

Quy tắc:

1. Chiều phụ thuộc trên áp cho mọi tầng của module, ESLint chặn cả `import type`. `import()` động không bị ESLint kiểm tra; các ngoại lệ hiện có được liệt kê ở §8 và trong `AGENTS.md`.
2. Code server của module khác chỉ import qua `@/modules/<m>/server` (hoặc `@/modules/identity/session`), không deep import `server/*`. `domain/`/`ui/` import theo đường dẫn file.
3. `domain/` không import `server/`, `ui/`, `session`, `@/shared/db`, `@/shared/env/server`, `@/shared/ui`, `@/shared/layout`, React, Next. Được phép dùng kiểu/`Decimal` từ `@/generated/prisma/client` (hiện `expenses/domain/money.ts`).
4. `ui/` không import runtime từ `server`, `server/*`, `session`, `@/shared/db`, `@/shared/env/server`; `import type` từ các nguồn này được phép (`allowTypeImports`). `server/` không import `ui/` và `session`.
5. `shared/` (trừ `shared/layout`) không import `@/modules/**`. `src/app/**` và `shared/layout` chỉ import server code qua entrypoint, không deep import `server/*`.
6. **Quy ước chưa được ESLint ép (backlog):** quy tắc 2 cấm deep import `server/*`, nhưng ESLint chưa chặn `import type` sâu vào `@/modules/<m>/server/*` từ `ui/` (group có `allowTypeImports`), và entrypoint (`server.ts`, `session.ts`) chỉ bị ép chiều phụ thuộc. Hiện chưa có vi phạm trong code.
7. **Test được miễn luật chiều phụ thuộc:** `**/*.test.ts`, `**/*.test.tsx` và `src/test/**` không chịu các luật `no-restricted-imports` ở trên, để test có thể `vi.mock` module ở tầng cao hơn. Ví dụ hiện có: `collaboration/server/liveblocks-webhook.test.ts` mock `@/modules/planning/server`.

## 5. Bảng mapping file

### shared (R1)

| Hiện tại | Đích |
|---|---|
| `lib/db.ts` | `shared/db/index.ts` |
| `lib/env/*` | `shared/env/*` |
| `lib/http/{errors,origin,route}.ts` | `shared/http/*` |
| `lib/utils.ts` | `shared/utils.ts` |
| `lib/format-money.ts` (+test) | `shared/money/format-money.ts` |
| `domain/trip/calendar-date.ts` | `shared/calendar/calendar-date.ts` (generic `YYYY-MM-DD`) |
| `components/ui/*` | `shared/ui/*` |
| `components/layout/*` | `shared/layout/*` |

### collaboration (R2)

| Hiện tại | Đích |
|---|---|
| `domain/plan/yjs-document.ts` | `collaboration/domain/yjs-document.ts` |
| `lib/liveblocks/server.ts` | `collaboration/server/liveblocks.ts` |
| `services/realtime-lock.ts` | `collaboration/server/realtime-lock.ts` |
| `services/realtime-service.ts` | `collaboration/server/realtime-service.ts` |
| `services/permission-cutover-service.ts` | `collaboration/server/permission-cutover-service.ts` |

`domain/plan/yjs-mutations.ts` → `planning/domain/` (người dùng: `collaborative-plan-workspace.tsx`, `date-change-service.ts`, test planning — đều thuộc planning).

### identity (R3)

| Hiện tại | Đích |
|---|---|
| `lib/auth/{constants,validation,redirect,notifications}.ts` | `identity/domain/*` |
| `lib/auth/{adapter,current-user,password,token}.ts` | `identity/server/*` |
| `lib/http/auth.ts` | `identity/server/request-auth.ts` |
| `services/auth-service.ts` | `identity/server/auth-service.ts` |
| `services/email-service.ts` | `identity/server/email-service.ts` |
| `components/auth/*` | `identity/ui/*` |
| `test/unit/auth-*.test.ts` | `identity/**` colocated |

### trips (R4)

| Hiện tại | Đích |
|---|---|
| `domain/trip/{validation,permissions}.ts` | `trips/domain/*` |
| `domain/trip/invite-token.ts` | `trips/server/invite-token.ts` (có `server-only`; chỉ `member-service` dùng) |
| `services/{trip,member}-service.ts`, `trip-currency-guard.ts` | `trips/server/*` |
| `components/trips/*`, `components/members/*` | `trips/ui/{directory,management,members}/` (overview đã chuyển sang `src/app/trips/[tripId]/_components/overview` ở R8b) |
| `test/unit/trip-domain.test.ts` | `trips/domain/` |

### expenses (R5)

| Hiện tại | Đích |
|---|---|
| `domain/expense/*` | `expenses/domain/*` |
| `services/{expense,settlement}-service.ts` | `expenses/server/*` |
| `components/expenses/*` | `expenses/ui/*` |
| `test/unit/m5-money-splits-settlement.test.ts` | `expenses/domain/` |

### planning (R6)

| Hiện tại | Đích |
|---|---|
| `domain/plan/*` (trừ yjs-document) | `planning/domain/*` |
| `services/{place,comment,itinerary,itinerary-sync,date-change,date-intent}-service.ts`, `plan-access.ts`, `plan-materialization.ts` | `planning/server/*` |
| `components/plan/*` | `planning/ui/*` |
| `test/unit/{plan-domain,m4-plan-domain,itinerary-sync-retry}.test.ts` | `planning/**` |

### community (R7)

| Hiện tại | Đích |
|---|---|
| `domain/public-plan/*` | `community/domain/*` |
| `services/{public-plan,clone-plan}-service.ts` | `community/server/*` |
| `components/community/*`, `components/publication/*` | `community/ui/{explore,detail,publication}/` |
| `test/unit/public-plan-domain.test.ts` | `community/domain/` |

### Ở lại

`test/unit/{environment,http-errors,mutation-origin,liveblocks-webhook}.test.ts` → colocate vào `shared/` hoặc `collaboration/` tương ứng. `src/mocks/*` → xem R0.

## 6. DAG và thứ tự thực hiện

Tuần tự trên một nhánh; mỗi bước một commit (hoặc vài commit nhỏ), không song song vì các bước cùng sửa import.

```text
R0 freeze → R1 shared → R2 collaboration → R3 identity → R4 trips
          → R5 expenses → R6 planning → R7 community → R8 boundaries+docs → R9 verify
```

### R0 — Freeze (Orchestrator)

- Commit plan này; tạo nhánh `refactor/ref-01-modules` từ commit plan.
- Inventory đã xác minh trước freeze (2026-10-17): `yjs-mutations` thuộc planning; `invite-token` chỉ `member-service` dùng; route `plan-mode` chỉ import enum `PlanMode` từ `@/generated/prisma/client` (không gọi Prisma, không cần sửa); `vi.mock` trỏ tới `@/lib/db`, `@/lib/liveblocks/server`, `@/services/itinerary-sync-service`, `@/services/public-plan-service`, `@/components/trips/trip-overview-map` — phải sửa cùng bước di chuyển file đích.
- R0b (nếu D4 duyệt xóa): xóa 3 component chết + test + mock không còn người dùng; commit riêng `refactor: remove unused mock-backed components`.
- Ghi nhận baseline: `pnpm typecheck`, `lint`, `format:check`, `test:unit` (146 pass tại `b1f750a`), và trạng thái môi trường integration DB.

### R1–R7 — Di chuyển từng module

Task contract chung (áp cho mỗi Rn, thay `<m>`):

- Role: BACKEND+FRONTEND (một agent, tuần tự)
- Allowed files: các file nguồn trong bảng mapping của `<m>`; `src/modules/<m>/**` hoặc `src/shared/**`; chỉ các dòng import trong `src/app/**`, `src/modules/**`, `src/test/**`, `src/auth.ts`.
- Forbidden: `prisma/**`, `src/generated/**`, `package.json`, lockfile, `eslint.config.mjs`, `vitest*.config.mts`, `docs/**`, mọi thay đổi logic/JSX/copy/style.
- Frozen contracts: `docs/02`, `03`, `04`, `05`, `11`, `13`.
- Required tests (mỗi bước): `corepack pnpm typecheck`, `lint`, `format:check`, `test:unit`; với R2–R4, R6–R7 thêm `test:integration` nếu DB test khả dụng.
- Stop conditions: phát hiện vòng phụ thuộc không cắt được bằng di chuyển; cần đổi logic để tách file; test đổi kết quả; cần sửa file forbidden.
- Acceptance: không còn file nào của `<m>` ở vị trí cũ; server code của module chỉ được import qua `server.ts` (hoặc `identity/session.ts`), `domain/`/`ui/` theo đường dẫn file (xem D3 amendment); số test pass không giảm; `git diff -M --stat` cho thấy rename thay vì delete+add.

### R8 — Boundaries + docs (Orchestrator, exclusive owner của config/docs)

- `eslint.config.mjs`: thêm `no-restricted-imports` theo glob để ép quy tắc §4 (không thêm dependency).
- Xóa thư mục rỗng `src/services`, `src/domain`, `src/components`, `src/lib`.
- Cập nhật `docs/05-services.md` (vị trí service), `docs/ui/component-map.md`, `README.md` nếu có mô tả cấu trúc, và thêm mục "Module structure" vào `AGENTS.md`.

### R9 — Verify (Verifier, độc lập)

- `corepack pnpm install --frozen-lockfile`, `db:generate`, `format:check`, `lint`, `typecheck`, `test:unit`, `test:integration`, `test:provider:liveblocks` (nếu có credential), `build`, `test:e2e` (sau khi xác nhận DB đích là DB test vì global-setup truncate `User`).
- So sánh số test với baseline R0; `git diff --check`; credential scan; xác nhận không đổi `prisma/**`, `package.json`, `src/app/**` ngoài dòng import.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Client bundle kéo `server-only` qua barrel | D3 hai entrypoint; `build` ở R9 |
| `vi.mock("@/services/...")` trong test trỏ đường dẫn cũ | Sửa cùng bước với file nguồn; grep `vi.mock` mỗi bước |
| Next route segment config / `"use client"` bị mất khi tách file | Chỉ `git mv`, không tách file client |
| E2E xóa dữ liệu DB | Chỉ chạy ở R9 sau khi xác nhận DB đích |
| Diff lớn khó review | Một commit mỗi module, rename-only |

## 8. Kết quả thực hiện (2026-10-17)

### Commits trên `refactor/ref-01-modules`

| Bước | Commit | Nội dung |
|---|---|---|
| R0 | `e32e19b` (main) | Freeze plan |
| R0b | `e253370` | Xóa 3 component chết + test + 5 mock (D4) |
| R1 | `6f55bb9` | `src/shared` |
| R2 | `12fb87d` | `collaboration` |
| R3 | `07dfeb0` | `identity` + `identity/session` |
| R4 | `8da218e` | `trips` + bỏ client barrels (D3 amendment) |
| R5 | `3d7e947` | `expenses` |
| R6 | `2821378` | `planning` |
| R7 | `b16021d` | `community` |
| R8 | `dc702f3` | ESLint boundaries + docs |
| R8a | `c7d196b` | Ghi ngoại lệ đã biết; chặn `identity/session` ở tầng `server/` |
| R8b | `2dc799b` | Chuyển Trip Overview + management dialog sang `src/app/trips/[tripId]/_components`; ESLint ép chiều ở mọi tầng |
| R8c | `aa6f2b7` | Đưa `trip-form`, `trip-actions` về `trips/ui/management`; đồng bộ plan với luật ranh giới |

### Thay đổi so với plan ban đầu

- **Bỏ `index.ts`:** client barrel kéo Prisma vào browser chunk qua `trips/index.ts` và làm `next build` thất bại (R4).
- **Thêm `identity/session.ts`:** `current-user`/`request-auth` phụ thuộc NextAuth nên phải tách khỏi `identity/server.ts` để service vẫn chạy được trong integration test Node (R3).
- **Thêm tầng composition `src/app/**/_components`:** Trip Overview và management dialog ghép UI của expenses/planning/community, nên không thể nằm trong `trips/ui` mà không phá chiều phụ thuộc (R8b).
- **ESLint ép chiều phụ thuộc ở mọi tầng:** plan ban đầu chỉ ép ở server/domain, nên `ui/` vẫn import ngược lên các module xếp cao hơn (R8b).

### Sai khác so với mapping ban đầu

- `lib/auth/notifications.ts` → `identity/ui/` (dùng `sessionStorage`, không thuần domain).
- `src/auth.ts` import trực tiếp file trong identity (không qua `server.ts`) để tránh vòng `auth.ts → identity/server.ts → current-user → auth.ts`.
- Hai unit test đổi `vi.mock` sang entrypoint mà code được test thực sự import: `collaboration/server/liveblocks-webhook.test.ts` (`@/modules/planning/server`) và `app/discover/page.test.tsx` (`@/modules/community/server`).
- `components.json` (shadcn aliases) trỏ `ui`/`utils` sang `@/shared/ui`, `@/shared/utils`.

### Ngoại lệ đã biết (không sửa trong REF-01 vì cần đổi logic)

- `collaboration/server/realtime-service.ts` dùng `import()` động tới `planning/server/itinerary-sync-service`, và `trips/server/trip-service.ts` dùng `import()` động tới `planning/server/date-change-service`. Hai phụ thuộc ngược chiều này đã tồn tại trước refactor (lazy import để né vòng); ESLint không kiểm tra `import()`. Ứng viên cho việc đảo phụ thuộc bằng callback/event sau này.
- `identity/server/request-auth.ts:3` và `identity/server/current-user.ts:5` import `@/auth` (`src/auth.ts`, cấu hình NextAuth của identity nằm ngoài module). Hai file này chỉ dùng được qua `identity/session`, mà chỉ `src/app` được import `session`. Backlog: dời cấu hình NextAuth vào module.

### Bằng chứng kiểm tra (Orchestrator, mỗi bước)

- `corepack pnpm typecheck`, `lint`, `format:check`: pass sau mỗi bước R1–R8.
- `corepack pnpm test:unit`: 146 pass tại baseline → 142 pass từ R0b trở đi (giảm đúng 4 test của `member-management.test.tsx` bị xóa).
- `corepack pnpm test:integration` (DB `tripshare_test` local): baseline và sau R2, R3, R4, R6, R7 đều **79 pass / 1 fail**; R5 chạy riêng `expense.integration.test.ts` 14/14 pass. Lỗi duy nhất có sẵn từ trước refactor: `auth.integration.test.ts > server-allowlists callback destinations embedded in verification links` mong đợi `/trips` nhưng code mặc định `/discover` — chính là mâu thuẫn chưa chốt giữa `docs/13` (landing Your Trips) và quyết định Explore-first. Không sửa trong REF-01.
- `corepack pnpm build`: fail ở R4 trước amendment D3, pass sau amendment và sau R7.
- Script kiểm tra đồ thị import từ mọi file `"use client"` (27 file) không tìm thấy đường tới `server-only`, Prisma client hay `node:*` sau R4–R7.
- ESLint boundaries được thử bằng 5 file vi phạm tạm thời (domain→react/db, server→module cao hơn, ui→server runtime, app→server deep, shared→module): cả 6 lỗi đều bị bắt; `import type` trong `ui/` không bị chặn.

### Phạm vi R9 (Verifier độc lập) — đã chạy, xem mục dưới

`test:provider:liveblocks` (cần credential), `test:e2e` (xác nhận DB đích trước vì global-setup truncate `User`), credential scan, so sánh rename-only bằng `git diff -M main...`.

### Phát hiện từ R9 (backlog, không thuộc REF-01)

Verifier độc lập kết luận **PASS WITH NOTES** trên `aa6f2b7`: không regression, không dòng đổi logic, bundle First Load JS lệch tối đa 9 B so với `b1f750a`. Các mục dưới đây là backlog, không sửa trong REF-01:

- **E2E: 4 lỗi có sẵn từ trước refactor.** `auth-flow:85` và `community-flow:135` (không thấy heading `My Trips`), `expense-flow:52` (`getByLabel('Expense')` khớp 4 phần tử), `trip-flow:51` (`getByText('M2 Member')` khớp 3 phần tử). Chạy `test:e2e` trên `b1f750a` cho đúng 4 lỗi này với cùng thông điệp. **Đã xử lý bởi TEST-FIX-01 (`27c9db0`, `d501dc8`)**; sửa xong lộ thêm 3 bước cũ phía sau (cũng đã sửa ở các commit này) và một khoảng trống UI: navbar trên `/discover` và `/plans/[publicPlanId]` không hiện user đã đăng nhập, đã sửa ở `8edf80b`.
- **Integration: 1 lỗi redirect.** `auth.integration.test.ts > server-allowlists callback destinations embedded in verification links` mong `/trips`, code trả `/discover` (xem "Bằng chứng kiểm tra" ở trên). **Đã xử lý bởi TEST-FIX-01 (`27c9db0`)**: landing sau đăng nhập = Explore (`/discover`), quyết định 2026-10-17 (docs/13 §12).
- **Khoảng hở ESLint còn lại:** `import()` động không bị `no-restricted-imports` kiểm tra; `src/auth.ts` không thuộc luật nào; các pattern dựa trên alias `@/` nên không bắt import tương đối (`../`; hiện có 0 trong `src/modules`, `src/shared`, `src/app`). Xem thêm §4 quy tắc 6–7.

### Backlog M9 (phát hiện ở TEST-FIX-01, chưa sửa)

- Playwright cho CI: bật `trace: "retain-on-failure"` và `screenshot: "only-on-failure"`. Hiện `playwright.config.ts` chỉ ghi trace khi retry (`on-first-retry`), mà local chạy `retries: 0`, nên lỗi E2E local chỉ để lại `error-context.md`. Không sửa trong TEST-FIX-01.

### Backlog UI/a11y (phát hiện ở TEST-FIX-01, chưa sửa)

- `src/modules/expenses/ui/expense-dashboard.tsx:596`: label "Paid by" bọc cả `<select>` nên accessible name gồm cả chữ của các option. Hướng sửa: dùng `<label htmlFor>` tách khỏi `<select>`.
- `src/app/trips/[tripId]/members/page.tsx:100–103`: screen reader đọc tên thành viên 2 lần (chữ `sr-only` của `Avatar` và `<h3>`). Hướng sửa: `Avatar` đặt `aria-hidden` khi bên cạnh đã có tên hiển thị.
