# FEAT-01 — Detailed implementation plan

- Nguồn quyết định: `docs/plans/23-feat-01-pre-release-plan.md` (G, S, R). Task Contracts: `docs/agents/tasks/feat-01-contracts.md`.
- Trạng thái: **COMPLETE 2026-10-18.** Verifier PASS, E2E 10/10 ba lần liên tiếp, `tripshare_dev` đã migrate, smoke qua app đạt, merge vào `main` (xem "Đóng đợt O2").

## Kết quả thực hiện (2026-10-18)

- Nhánh tích hợp `feat/feat-01` từ baseline `73522ed` (= `main` `76f5760` + commit ghi SHA). Merge theo thứ tự: B2 `1f1adb6` → B1 `5a846a7` → F2 `3140362` → F1 `1dc5675` → gộp docs nháp `b3a337c` + `e77d4ac` → sửa Minor của verifier: B2 `275bdda`, F1 `8c9bf49`.
- Gates cuối trên `8c9bf49` (Orchestrator chạy): `corepack pnpm typecheck` exit 0; `lint` exit 0; `format:check` exit 0; `test:unit` 48 file, **257/257** (baseline 199); `node scripts/check-client-boundary.mjs` 31 entry, 0 server leak; số exception module 1 mỗi file; `build` thành công, 3 route mới là dynamic; `test:integration` trên `tripshare_test` 7 file, **99/99** (baseline 80); `git diff --check 73522ed..HEAD` sạch.
- Migration: B2 chạy `prisma migrate deploy` trên schema tạm trống trong `tripshare_test` (7/7) và trên schema tạm chỉ có 001–006 (chỉ áp 007, giữ dữ liệu), `migrate diff` không lệch, rồi xóa schema tạm; `tripshare_test` (`public`) đã áp 007. Verifier xác nhận SQL = diff sinh tự động + 2 CHECK viết tay, `migrate status` up to date, không drift; verifier không tự deploy lại được vì hook chặn đọc `.env.test.local` cho config tạm.
- Property test danh sách ổn định: seed `0xfea701`, 5.000 bộ; B2 và verifier đều thử thay bằng greedy chạy lại từ đầu → fail (set 76 + ca A–F), hoàn lại → pass.
- Verifier (V1): **PASS**, 0 Critical/Major, 4 Minor. Đã sửa: (1) khóa `TripMember FOR SHARE` khi ghi payment (+1 integration test có kiểm tra bắt lỗi); (3) `encodeURIComponent(tripId)` trong `place-search.tsx`; (4) `INVALID_ORIGIN` cho DELETE payment trong `docs/03`. (2) B2 sửa fixture `expense-dashboard.test.tsx` ngoài allowlist: sai lệch được Orchestrator duyệt trước (chỉ thêm `payments`/`reduction` cho typecheck).
- Quyết định tùy ý được chấp nhận: 409 `SETTLEMENT_CHANGED` cho số tiền currency không biểu diễn được; Undo gặp 404 thì tải lại và báo "This payment was already removed."; Escape đóng danh sách gợi ý trước, lần hai mới đóng sheet; mã lỗi `GEOCODING_BASE_URL` sai → 500.
- Smoke Photon thật (gọi thẳng endpoint bằng Node, không qua app): "Cầu Rồng" 941 ms, "Hội An" 292 ms, "Chợ Bến Thành" 233 ms, "My Khe" 220 ms, đều HTTP 200, 5 feature; GeoJSON `Point [lon, lat]` và các trường `name/street/district/city/state/country/osm_value` khớp mapping; tên tiếng Việt giữ dấu.

### Đóng đợt O2 (2026-10-18)

- `review follow-ups` (a) `clock_timestamp()` ở `prisma/schema.prisma:222` và `migration.sql:9`, (b) ví dụ A–F ở `docs/06-debt-simplification-revised.md:200-234`, (c) Undo payment không phải mới nhất ở `money-splits-settlement.test.ts:403` và `expense.integration.test.ts:599`: đã có sẵn, không cần commit sửa.
- Gates full trên `6374581`: typecheck/lint/format exit 0; unit 257/257; boundary 0 leak; exception 1 mỗi file; build OK. `test:integration` 99/99 (lần đầu 99 fail do PostgreSQL `localhost:5432` không chạy, `P1001`; chạy lại sau khi user bật DB: 99/99).
- E2E lần đầu: 9/10. `plan-flow.spec.ts:151` tìm "Saved places" trong khi sheet chi tiết (modal) còn mở, nên vùng nền bị ẩn khỏi accessibility tree; Place đã lưu đúng. Lỗi test, user duyệt sửa: `6993094` test(e2e): assert saved place after closing the detail sheet. Sau đó `corepack pnpm test:e2e` ba lần liên tiếp: 10/10 (4.1m), 10/10 (3.9m), 10/10 (3.9m).
- `tripshare_dev`: `prisma migrate status` báo chờ đúng `20261019000000_settlement_payment`; user đồng ý; `prisma migrate deploy` áp migration này; status sau đó "Database schema is up to date!".
- Smoke qua app trên `tripshare_dev` (3 tài khoản smoke `feat01-{owner,member,friend}@example.test`, trip "FEAT-01 Đà Nẵng smoke"): `GET /place-search` "Cầu Rồng" 200, 5 kết quả, 3752 ms (lần đầu, gồm compile route trong dev); "Hội An" 200, 5 kết quả, 342 ms; "Cầu Rồng" lần hai 200, 61 ms (Data Cache). Expenses: 2 expense → `reduction` 4 → 2; tick `Feat Member → Feat Owner 40,000` → dòng còn lại giữ nguyên, Paid 1; tick dòng còn lại → "Everyone is settled up."; Undo khoản của Friend → dòng `Feat Friend → Feat Owner 130,000` quay lại, khoản kia giữ nguyên.
- Ảnh chụp (gitignored) `.tripshare/playwright-mcp/feat01-*.png`: Expenses chưa tick / đã tick / settled up và dialog thêm Place có gợi ý / lỗi 503 (503 giả lập bằng `page.route` trong trình duyệt), mỗi trạng thái ở 1440 và 390, sáng và tối (20 ảnh).
- Ghi chú quan sát (không chặn): trình duyệt MCP không tải được tile OSM (`ERR_CONNECTION_REFUSED`), có từ trước FEAT-01; ảnh đầu tiên sau khi đổi kích thước hoặc theme ở 390 có thể render cũ (computed style đúng), đã chụp lại; Photon có thể trả hai kết quả cùng tên khác tọa độ ("Cầu Hằng Điều"), bộ lọc trùng theo tên + tọa độ giữ cả hai đúng thiết kế.
- Baseline: `main` @ `e431ff0` (UI-01 P0–P2 đã merge; E2E 10/10, integration 80/80 theo báo cáo UI-01). Nếu session UI còn commit sửa border thì baseline là `main` sau commit đó; Orchestrator ghi SHA vào contracts trước khi giao việc.
- Ước lượng: B2 ~2–2,5 ngày (gồm danh sách ổn định và property test), B1 ~1 ngày, F2 ~1–1,5 ngày, F1 ~1 ngày, V1 + O2 ~0,5–1 ngày. Tuần tự ~5–6 ngày; chạy B1 ∥ B2 và F1 ∥ F2 thì ~3–4 ngày.

## 0. Bước chuẩn bị (O1, Orchestrator)

1. Chờ session UI xong việc sửa border và working tree sạch ngoài các file docs FEAT-01.
2. Chuyển sang `main`, tạo nhánh `docs/feat-01-plan`, commit riêng: `AGENTS.md`, `docs/01-overview-final.md`, `docs/02-erd-final.md` (invite chỉ qua link), plan 23, plan 24, contracts. Merge vào `main`; SHA đó là baseline FEAT-01.
3. Kiểm tra `tripshare_test` bằng `node scripts/check-test-db.mjs`; ghi baseline: `corepack pnpm test:unit`, `test:integration` (kỳ vọng 80 pass).
4. Tạo worktree `../tripshare-worktrees/feat-01-b1` và `feat-01-b2` từ baseline (nhánh `agent/feat-01/b1-place-search`, `agent/feat-01/b2-settlement-payment`).
5. Chống conflict docs khi B1 ∥ B2: hai task chỉ sửa trực tiếp docs riêng của mình (B2: `docs/02`, `docs/04`, `docs/06`; B1: `docs/10`, `.env.example`). Phần cho docs dùng chung (`docs/01`, `docs/03`, `docs/05`) ghi vào file nháp riêng `docs/plans/feat-01-drafts/b1-docs.md` và `b2-docs.md`; Orchestrator gộp ở O2 rồi xóa thư mục nháp.

## 1. FEAT-01-B2 — SettlementPayment (backend)

### 1.1 Schema (`prisma/schema.prisma`)

```prisma
model SettlementPayment {
  id         String   @id @default(cuid())
  tripId     String
  fromUserId String
  toUserId   String
  amount     Decimal  @db.Decimal(20, 4)
  createdBy  String
  createdAt  DateTime @default(dbgenerated("clock_timestamp()")) @db.Timestamptz(3)
  trip       Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  fromUser   User     @relation("SettlementPaymentFrom", fields: [fromUserId], references: [id], onDelete: Restrict)
  toUser     User     @relation("SettlementPaymentTo", fields: [toUserId], references: [id], onDelete: Restrict)
  creator    User     @relation("SettlementPaymentCreator", fields: [createdBy], references: [id], onDelete: Restrict)

  @@index([tripId, createdAt(sort: Desc), id(sort: Desc)])
  @@index([fromUserId])
  @@index([toUserId])
  @@index([createdBy])
}
```

Thêm back-relation tương ứng vào `Trip` và `User` (3 relation có tên).

`createdAt` dùng `clock_timestamp()` thay vì `now()`. Thứ tự phát lại payment là một phần của thuật toán (§1.3), mà `now()` trong PostgreSQL trả về thời điểm transaction **bắt đầu**: transaction xếp hàng sau khóa Trip vẫn có thể mang `createdAt` sớm hơn transaction commit trước nó. `clock_timestamp()` lấy thời điểm chạy câu lệnh; INSERT chạy sau khi đã giữ khóa Trip, nên thứ tự `createdAt` trùng thứ tự commit. Nếu hai payment trùng mili giây, tie-break bằng `id` có thể khác thứ tự commit, nhưng không đổi kết quả: hai payment được validate tuần tự trên cùng danh sách thì cả hai đều khớp dòng gốc khi phát lại. Service không tự gán `createdAt`.

### 1.2 Migration `prisma/migrations/20261019000000_settlement_payment/migration.sql`

- Tên thư mục theo đúng quy ước hiện có của repo: timestamp + tên (`20260927081616_init_auth` … `20261004000000_public_plan`). Repo không dùng tiền tố `00N_`; "001…006" trong docs chỉ là số thứ tự logic. Timestamp `20261019000000` lớn hơn `20261004000000` nên chạy sau 006.
- Sinh bằng `prisma migrate diff` từ schema 006 sang schema mới (không `db push`, không `migrate dev` trên `tripshare_dev`), rồi thêm tay:

```sql
-- prisma migrate diff sinh: "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp()
ALTER TABLE "SettlementPayment"
  ADD CONSTRAINT "SettlementPayment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "SettlementPayment_distinct_parties" CHECK ("fromUserId" <> "toUserId");
```

- Kiểm tra: `prisma migrate deploy` trên `tripshare_test` (a) từ DB trống, (b) từ trạng thái đã có 006. Migration 001–006 không đổi một byte.

### 1.3 Domain (`src/modules/expenses/domain/`)

- `dto.ts`:
  - `SettlementPaymentDto { id; fromUserId; toUserId; amount: string; createdBy; createdAt: string }`.
  - `SettlementDto` thêm `payments: SettlementPaymentDto[]` và `reduction: { directCount: number; simplifiedCount: number }`. Trường cũ giữ nguyên.
- `settlement.ts`:
  - Thêm `export interface AccountingPayment { fromUserId; toUserId; amount: string; createdAt: string; id: string }`.
  - Tách vòng greedy hiện có thành hàm thuần `simplifyBalances(balances: Map<string, bigint>)` (không đổi thuật toán, tie-break `userId ASC`).
  - `calculateSettlement(currency, memberIds, expenses, payments: AccountingPayment[] = [])`:
    1. `expenseBalances` từ Expense như hiện tại (giữ kiểm tra split và tổng bằng 0). `balances` trả ra = `expenseBalances` cộng mọi payment (`balance[from] += amount`, `balance[to] -= amount`).
    2. **Danh sách ổn định (D-FEAT01-S10, user chọn 2026-10-18):** `plan = simplifyBalances(expenseBalances)`; duyệt payment theo `(createdAt ASC, id ASC)`, cộng dồn payment vào `running` balance:
       - nếu payment khớp chính xác (from, to, amount theo minor units) một dòng trong `plan` → bỏ dòng khớp đầu tiên, giữ nguyên thứ tự các dòng còn lại;
       - nếu không khớp (expense đã đổi sau lần tick đó) → `plan = simplifyBalances(running)`.
    3. `transfers` = `plan` sau khi duyệt hết.
  - Lý do: chạy thử greedy trên 76.042 lần tick ngẫu nhiên, tính lại từ đầu sau mỗi payment làm các transfer khác đổi người nhận trong 3.436 lần (~4,5%). Cách phát lại ở trên bảo đảm: khi expense không đổi, tick một dòng chỉ làm dòng đó biến mất; danh sách luôn trả hết đúng `balances`; expense đổi thì mới có thể tính lại toàn bộ.
  - Giữ `countBaselineObligations` như hiện có.
- `validation.ts`: `createSettlementPaymentSchema = z.strictObject({ fromUserId: z.string().min(1), toUserId: z.string().min(1), amount: decimalText })` + refine `fromUserId !== toUserId`.

### 1.4 Service

- Tách `lockTrip` và `lockActiveActor` (hiện là hàm private trong `expense-service.ts`) sang file mới `src/modules/expenses/server/expense-locks.ts`; `expense-service.ts` import lại, không đổi hành vi.
- `settlement-service.ts` `getSettlement`: đọc thêm `settlementPayment.findMany({ where: { tripId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] })` trong cùng transaction RepeatableRead.
  - `transfers`/`balances` = `calculateSettlement(..., expenses, payments)`.
  - `reduction.directCount` = `countBaselineObligations(expenses)`; `reduction.simplifiedCount` = `calculateSettlement(..., expenses).transfers.length` (không truyền payments).
  - `payments` map sang DTO, amount format theo currency precision như expense.
- File mới `settlement-payment-service.ts`:
  - `createSettlementPayment(actorId, tripId, input)` trong một `prisma.$transaction`:
    1. `lockActiveActor` (FOR SHARE User) → `lockTrip` (FOR UPDATE Trip, lấy currency) — cùng thứ tự khóa với `createExpense` để không deadlock.
    2. Actor phải là member hiện tại (`FORBIDDEN` nếu không).
    3. Actor phải là `fromUserId` hoặc `toUserId` (`FORBIDDEN`, message "Only the payer or the receiver can mark this transfer.").
    4. Đọc members, expenses, payments; tính settlement bằng đúng hàm hiển thị (`calculateSettlement` với payments, danh sách ổn định); tìm transfer có `fromUserId`, `toUserId` trùng và amount bằng nhau tính theo minor units. Không có → `409 SETTLEMENT_CHANGED`.
    5. `create` với `createdBy = actorId`; trả DTO; status 201.
  - `deleteSettlementPayment(actorId, tripId, paymentId)`: cùng thứ tự khóa; actor là member hiện tại; `findFirst({ id: paymentId, tripId })` không có → `404 SETTLEMENT_PAYMENT_NOT_FOUND`; actor không phải một trong hai bên → `403 FORBIDDEN`; `delete`.
- `src/modules/expenses/server.ts`: thêm `export * from "./server/settlement-payment-service";`.
- `src/modules/trips/server/trip-currency-guard.ts`: điều kiện khóa thành `expense.count > 0 || settlementPayment.count > 0` (trips gọi Prisma trực tiếp, không import module expenses nên không vi phạm thứ bậc module).

### 1.5 Routes

- `src/app/api/v1/trips/[tripId]/settlement/payments/route.ts` `POST`: `assertSameOrigin` → `requireApiUser` → `parseJsonBody(request, createSettlementPaymentSchema)` → `201`.
- `src/app/api/v1/trips/[tripId]/settlement/payments/[paymentId]/route.ts` `DELETE`: `assertSameOrigin` → `requireApiUser` → `204` (body rỗng).
- `settlement/route.ts` không đổi code (DTO mở rộng tự đi qua).

### 1.6 Test

- Unit (`money-splits-settlement.test.ts`):
  - **Property test (bắt buộc)**: sinh ngẫu nhiên ≥ 5.000 bộ balance (3–8 người, có trường hợp bằng nhau để thử tie-break), rồi tick lần lượt các dòng ngẫu nhiên lấy từ danh sách đang hiển thị cho tới khi hết. Sau mỗi lần tick: danh sách mới = danh sách cũ bỏ đúng dòng vừa tick, các dòng khác giữ nguyên cả thứ tự; áp danh sách lên `balances` luôn về 0; tick hết thì danh sách rỗng và mọi balance bằng 0. Dùng seed cố định để chạy lại được; không thêm package (viết bộ sinh số ngẫu nhiên nhỏ trong test).
  - Property test thứ hai: sau vài lần tick, đổi expense (thay `expenseBalances`) → danh sách vẫn trả hết đúng `balances`.
  - Test hồi quy với ví dụ đã thấy khi chạy thử: balances `A 8, B −8, C −9, D −2, E −7, F 18`, tick `D→F 1` → còn lại `C→F 9, B→F 8, E→A 7, D→A 1`.
  - Undo không phải payment mới nhất: tick dòng `a` rồi dòng `b`, sau đó xóa payment `a` → danh sách bằng danh sách gốc bỏ `b`, thứ tự giữ nguyên.
  - payment bằng đúng một transfer → transfer đó biến mất, các transfer khác không đổi;
  - tổng balance vẫn bằng 0 với payment; payment làm âm ngược → transfer chiều ngược lại;
  - thêm expense sau payment → kết quả đúng;
  - JPY (0 chữ số thập phân) và USD (2 chữ số) với payment;
  - `reduction` không đổi khi thêm payment.
- Integration (`expense.integration.test.ts`, nhóm mới "settlement payments"):
  - payer tick → 201, balances/transfers cập nhật; payee bỏ tick → 204, quay về như cũ;
  - tick hai dòng `a`, `b` rồi Undo `a` (không phải payment mới nhất) → 204, `transfers` bằng danh sách gốc bỏ `b`, thứ tự giữ nguyên;
  - `createdAt` của hai payment tạo tuần tự trong cùng trip tăng dần theo thứ tự commit (default `clock_timestamp()` có trong migration);
  - member thứ ba tick/bỏ tick → 403; non-member → 403; user DELETED → 403 `ACCOUNT_DISABLED`;
  - `(from,to,amount)` cũ sau khi có expense mới → 409 `SETTLEMENT_CHANGED`;
  - hai request tick cùng transfer chạy đồng thời (`Promise.allSettled`) → đúng một 201, một 409;
  - payment của trip khác → 404; xóa Trip → payment bị cascade;
  - `planMode = VIEW` không chặn;
  - member bị remove vẫn giữ payment lịch sử; bên còn lại vẫn tick được transfer liên quan tới người đã rời.
- `trip.integration.test.ts`: đổi currency khi chỉ có payment (đã xóa hết expense) → 409 `TRIP_CURRENCY_LOCKED`.
- `clone-plan.integration.test.ts`, `public-plan.integration.test.ts`: trip nguồn có payment → clone không có payment nào, snapshot publish không chứa chuỗi id/amount của payment.
- Lưu ý: hàm `clean()` trong test xóa Trip trước User nên cascade đã xử lý bảng mới; E2E `global-setup` dùng `TRUNCATE "User" CASCADE` nên cũng không cần sửa.

### 1.7 Docs

Docs riêng của B2 (sửa trực tiếp, B1 không đụng):

- `docs/02-erd-final.md`: model `SettlementPayment`, thay quyết định #2.
- `docs/04-auth-permissions.md`: dòng quyền "tick/bỏ tick: payer hoặc payee, member hiện tại, ACTIVE".
- `docs/06-debt-simplification-revised.md`: §1 bỏ câu "Không có SettlementRecord"; §2 thêm payment vào net balance; mục mới "Danh sách ổn định" mô tả cách phát lại, ghi bất biến đã kiểm chứng bằng property test, và có **ví dụ chạy tay** A–F: balance ban đầu `A 8, B −8, C −9, D −2, E −7, F 18` → greedy `C→F 9, B→F 8, E→A 7, D→A 1, D→F 1` → D tick `D→F 1` → tính lại từ đầu cho `C→F 9, B→A 8, E→F 7, D→F 1` (B và E bị đổi người nhận) so với phát lại cho `C→F 9, B→F 8, E→A 7, D→A 1` (chỉ dòng vừa tick biến mất); nêu lý do `createdAt` dùng `clock_timestamp()`; §11 ghi `reduction`; dòng ngoài phạm vi "không hỗ trợ trả một phần hoặc số tiền tự nhập".

Docs dùng chung với B1 (`docs/01`, `docs/03`, `docs/05`): **không sửa trực tiếp**. Ghi nội dung cần thêm vào `docs/plans/feat-01-drafts/b2-docs.md` (vị trí chèn + nguyên văn). Orchestrator gộp vào docs chính ở O2.

- `docs/03-api-routes.md`: settlement response mới, hai route payments, hai error code mới.
- `docs/05-services.md`: settlementService đọc payments và dùng danh sách ổn định; settlementPaymentService.
- `docs/01-overview-final.md` §5 Expense Tracking: một bullet về đánh dấu đã trả.

## 2. FEAT-01-B1 — Place search (backend)

### 2.1 Env

- `src/shared/env/schema.ts`: `geocodingEnvironmentSchema = z.object({ GEOCODING_BASE_URL: z.string().url().default("https://photon.komoot.io") })`, kèm hàm parse.
- `src/shared/env/server.ts`: `getGeocodingEnvironment()` (cache như `getAuthEnvironment`).
- `.env.example`: thêm `GEOCODING_BASE_URL=` (để trống = Photon mặc định). `environment.test.ts`: default và URL sai.

### 2.2 Domain (`src/modules/planning/domain/`)

- `dto.ts`: `PlaceSearchResultDto { name: string; address: string | null; latitude: number; longitude: number; category: string | null }`, `PlaceSearchResponseDto { results: PlaceSearchResultDto[] }`.
- `validation.ts`: `placeSearchQuerySchema`: `q` trim 3–200; `lat` `z.coerce.number().min(-90).max(90).optional()`, `lon` tương tự −180..180; refine "cả hai hoặc không cái nào".

### 2.3 Service `src/modules/planning/server/place-search-service.ts`

1. `searchPlaces(userId, tripId, query)`: kiểm tra quyền trước khi gọi ra ngoài — `prisma.$transaction((tx) => requirePlanAccess(tx, userId, tripId))` (đọc, `write = false`, mọi planMode).
2. URL: `${GEOCODING_BASE_URL}/api/?q=<q>&limit=5` (+ `&lat=&lon=` khi có). Không gửi `lang` (giữ tên tiếng Việt).
3. `fetch(url, { headers: { "User-Agent": "TripShare/0.1 (+<APP_URL>)", Accept: "application/json" }, signal: AbortSignal.timeout(5000), next: { revalidate: 86400 } })`. Cơ chế `next.revalidate` theo `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/fetch.md`; route vẫn động vì đọc session.
4. Parse body bằng zod schema GeoJSON tối thiểu (`features[].geometry.coordinates: [lon, lat]`, `features[].properties` các trường chuỗi tùy chọn).
5. Map từng feature:
   - `name` = `properties.name` ?? `street + housenumber` ?? `city`; không có thì bỏ feature.
   - `address` = nối `[street housenumber], district, city, state, country`, bỏ phần rỗng và phần trùng với `name`, phân cách `", "`; rỗng → `null`.
   - `category` = `osm_value` thay `_` bằng khoảng trắng, hoặc `null`.
   - Cắt `name` 160, `address` 500, `category` 80 ký tự (khớp `createPlaceSchema`). Bỏ tọa độ ngoài khoảng hợp lệ. Bỏ kết quả trùng (cùng name + tọa độ làm tròn 5 chữ số).
6. Lỗi mạng, timeout, non-2xx, JSON sai → `AppError({ code: "GEOCODING_UNAVAILABLE", status: 503 })`. Dùng 503 vì `HttpErrorStatus` dùng chung chưa có 502 và FEAT-01 không đổi error envelope dùng chung.
7. Không `console.log` query.

### 2.4 Route `src/app/api/v1/trips/[tripId]/place-search/route.ts`

`GET`: `requireApiUser` → đọc `searchParams` (`q`, `lat`, `lon`) giống `public-plans/route.ts` → `placeSearchQuerySchema.parse` (ZodError tự thành 400 qua `errorResponse`) → `searchPlaces` → `200`.

### 2.5 Test

- Unit `place-search-service.test.ts` (mock `fetch` và `requirePlanAccess`/prisma): mapping đủ trường, thiếu trường, cắt độ dài, tọa độ sai bị bỏ, trùng bị bỏ, bias chỉ gửi khi đủ cặp, `lang` không có trong URL, timeout/500/JSON sai → 503, không gọi `fetch` khi quyền bị từ chối.
- `plan-domain.test.ts`: `q` 2 ký tự → lỗi, 201 ký tự → lỗi, chỉ có `lat` → lỗi.
- Integration `plan.integration.test.ts` (mock `fetch` toàn cục): non-member 403, DELETED 403, member ở VIEW 200.

### 2.6 Docs

- Docs riêng của B1 (sửa trực tiếp): `docs/10-deployment.md` — biến `GEOCODING_BASE_URL` tùy chọn; ghi rõ mọi request tìm kiếm đi ra từ IP của server nên nếu Photon public throttle thì toàn bộ người dùng cùng mất tìm kiếm (click bản đồ vẫn dùng được); hướng xử lý: đổi `GEOCODING_BASE_URL` sang Photon tự host hoặc provider có key.
- Docs dùng chung với B2 (`docs/01`, `docs/03`, `docs/05`): ghi vào `docs/plans/feat-01-drafts/b1-docs.md`, Orchestrator gộp ở O2.
  - `docs/03-api-routes.md`: section mới trong Places.
  - `docs/05-services.md`: placeSearchService.
  - `docs/01-overview-final.md` §5 Bản đồ: một bullet.

## 3. FEAT-01-F2 — Settle-up UI

### 3.1 Dữ liệu

- `src/app/trips/[tripId]/expenses/page.tsx`: `referencedIds` thêm `fromUserId`, `toUserId`, `createdBy` của mọi payment để `getExpenseDisplayNames` có tên cho cả người đã rời trip.
- Dashboard đã có `refresh()` tải lại expenses + settlement; mọi thao tác tick/bỏ tick gọi API rồi `refresh()`.

### 3.2 Component mới `src/modules/expenses/ui/settle-up.tsx`

Props: `settlement`, `names`, `currency`, `currentUserId`, `tripId`, `onChanged()`.

- **Suggested transfers** (thay khối hiện tại trong `expense-dashboard.tsx`): mỗi dòng giữ layout hiện có (avatar, "A → B", số tiền) và thêm checkbox "Mark as paid".
  - Bật khi `currentUserId` là `fromUserId` hoặc `toUserId`; người khác thấy checkbox `disabled` kèm `title`/mô tả "Only {A} or {B} can mark this".
  - Khi tick: checkbox chuyển pending (disabled + spinner), `POST .../settlement/payments` với đúng `{ fromUserId, toUserId, amount }` của dòng → `onChanged()`.
  - `409` → `onChanged()` + thông báo `role="status"`: "Balances changed. Please check the transfers again."; lỗi khác → `role="alert"`, checkbox về trạng thái cũ.
  - Không có hộp thoại xác nhận (bỏ tick được).
- **Paid** (khối mới, chỉ hiện khi có payment): "A paid B · số tiền · Marked by C · thời điểm" (dùng formatter dùng chung của UI-01). Nút "Undo" chỉ cho hai bên liên quan, gọi `DELETE` → `onChanged()`.
- **Reduction line**: khi `reduction.directCount > reduction.simplifiedCount`: "Simplified from N direct debts to M transfers", đặt dưới tiêu đề Suggested transfers.
- Copy cũ "These are suggestions, not confirmation that money was sent or received." thay bằng "Tick a transfer once the money is sent. Only the payer or the receiver can tick it."
- Khi `transfers` rỗng và có payment: "Everyone is settled up."
- Badge số lượng = số transfer còn lại. Screen reader đọc dòng như hiện tại ("Linh pays Mai"), checkbox có label "Mark Linh pays Mai {amount} as paid".

### 3.3 Test

- `settle-up.test.tsx`: checkbox bật/tắt theo viewer; gửi đúng body; pending; 409 → gọi `onChanged` và hiện thông báo; lỗi 500 → alert và bỏ pending; Undo chỉ hiện cho hai bên; reduction line ẩn khi `directCount <= simplifiedCount`; trạng thái "settled up".
- `expense-dashboard.test.tsx`: cập nhật fixture `SettlementDto` có `payments: []` và `reduction`.
- E2E `expense-flow.spec.ts` (đã có hai context owner/member): owner tạo expense chia đều → member (người nợ) tick → owner reload thấy dòng trong Paid và transfer biến mất → owner (người nhận) Undo → transfer quay lại. Thêm một user thứ ba chỉ khi spec đã có sẵn; nếu không, kiểm tra quyền của bên thứ ba bằng component test và integration test.

### 3.4 Chụp màn hình

Playwright MCP 1440 và 390, light và dark: tab Expenses có transfer chưa tick, đã tick, settled up.

## 4. FEAT-01-F1 — Place search UI

### 4.1 Component mới `src/modules/planning/ui/place-search.tsx`

Props: `tripId`, `bias?: { latitude; longitude }`, `onSelect(result: PlaceSearchResultDto)`.

- Combobox ARIA: `input role="combobox"` + `aria-expanded`, `aria-controls`, `aria-activedescendant`; `ul role="listbox"`; mỗi kết quả `role="option"` hiện tên (đậm) và địa chỉ (mờ).
- Gõ ≥ 3 ký tự → debounce 350 ms → `GET .../place-search?q=&lat=&lon=`; `AbortController` hủy request trước khi gửi request mới.
- Trạng thái: đang tìm ("Searching…" `role="status"`), không có kết quả ("No matches. Click the map or enter coordinates."), 503 ("Search is unavailable right now. Click the map or enter coordinates.").
- Bàn phím: ↑/↓ chọn, Enter chọn (không submit form), Esc đóng danh sách.
- Dòng nhỏ dưới danh sách: "Search by Photon · © OpenStreetMap contributors".

### 4.2 Gắn vào `plan-place-workspace.tsx`

- Chỉ hiện ở chế độ tạo Place (`creating`), đặt trên ô "Place name"; `autoFocus` chuyển từ "Place name" sang ô tìm kiếm.
- `bias` = trung bình tọa độ các Place đang active của trip; không có Place nào thì không gửi bias. Không sửa `place-map.tsx`; sau khi lưu, bản đồ đã tự bay tới Place mới qua `selectedId` như hiện tại.
- `onSelect` điền `name`, `address ?? ""`, `category ?? ""`, `latitude.toFixed(6)`, `longitude.toFixed(6)` vào `draft`; user vẫn sửa được trước khi bấm "Save place".
- Click bản đồ để tạo Place (điền sẵn tọa độ) vẫn như cũ.

### 4.3 Test

- `place-search.test.tsx` (fake timers + mock fetch): < 3 ký tự không gọi; debounce gom nhiều lần gõ thành một request; request cũ bị abort; ↑/↓/Enter chọn và gọi `onSelect`; Esc đóng; 503 hiện thông báo fallback; có bias thì có `lat`/`lon` trong URL.
- E2E trong `plan-flow.spec.ts`: `page.route("**/place-search**")` trả 2 kết quả giả → gõ, chọn, Save → Place xuất hiện trong danh sách và trên bản đồ. Không gọi Photon thật trong E2E.

### 4.4 Chụp màn hình

1440 và 390, light và dark: dialog thêm Place có danh sách gợi ý, trạng thái lỗi.

## 5. FEAT-01-V1 — Verifier

Theo contract V1. Trọng tâm:

- Ma trận quyền payment (payer, payee, bên thứ ba, non-member, DELETED, VIEW) và place search (member, non-member, DELETED).
- Không gọi Photon từ trình duyệt (kiểm tra network trong E2E/MCP và `check-client-boundary`).
- Không có payment trong publish/clone.
- Thứ tự khóa nhất quán ở mọi chỗ ghi: `createExpense`, `updateExpense`, `deleteExpense`, tạo/xóa payment khóa User (FOR SHARE) rồi Trip (FOR UPDATE); `updateTrip` (đổi currency) và nhánh đổi ngày kèm currency qua `changeTripDates` khóa Trip và không khóa User sau Trip. (Orchestrator đã kiểm tra trên `e431ff0`: create/update/delete expense đều User → Trip; `updateTrip` chỉ khóa Trip; V1 xác nhận lại trên code tích hợp, kể cả `changeTripDates`.)
- Danh sách ổn định: property test có thật, seed cố định, ≥ 5.000 bộ, và fail nếu bỏ cách phát lại (verifier thử tạm thay bằng greedy thuần để thấy test bắt được, rồi hoàn lại).
- Số lượng exception module (`rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips`) vẫn 1 mỗi file.

## 6. FEAT-01-O2 — Đóng đợt

1. Merge theo thứ tự B2 → B1 → F2 → F1 vào nhánh tích hợp `feat/feat-01`; gộp `docs/plans/feat-01-drafts/{b1,b2}-docs.md` vào `docs/01`, `docs/03`, `docs/05` trong một commit docs riêng, xóa thư mục nháp; rồi chạy V1.
2. Gates: `gates` full + `test:integration` + kiểm tra migration (DB trống và từ 006).
3. `node scripts/check-test-db.mjs` rồi `corepack pnpm test:e2e` (kỳ vọng 10 test cũ + các test mới).
4. Smoke tay với Photon thật trên dev: tìm "Cầu Rồng", "Hội An", "Bến Thành"; ghi kết quả và độ trễ vào plan 23.
5. `prisma migrate deploy` lên `tripshare_dev` (không reset) sau khi user đồng ý.
6. Cập nhật status trong plan 23/24 và `AGENTS.md` từ bằng chứng; merge vào `main`; báo cáo user. Sau đó mới mở M9.

## 7. Mặc định đã duyệt (review 2026-10-18)

1. Tick không có hộp thoại xác nhận (vì Undo được).
2. Ô tìm kiếm chỉ hiện khi tạo Place mới, không hiện khi sửa Place có sẵn.
3. Bias tìm kiếm theo trung bình các Place đã có trong trip. Trip nhiều thành phố có thể cho điểm trung bình lệch xa, nhưng bias chỉ ảnh hưởng thứ tự kết quả nên chấp nhận.
4. Danh sách transfer ổn định khi tick (§1.3, user chọn).
