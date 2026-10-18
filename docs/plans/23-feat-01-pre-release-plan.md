# FEAT-01 — Pre-release additions (place search, settle-up checklist, reduction count)

- Task family: FEAT-01 (sau UI-01, **trước M9**; không phải M9)
- Detailed plan: `docs/plans/24-feat-01-detailed-implementation-plan.md`
- Implementation: **done on `feat/feat-01` 2026-10-18, verifier PASS; E2E, screenshots, dev-DB migrate and merge to `main` pending** (chi tiết: plan 24 "Kết quả thực hiện").
- Status: **FROZEN 2026-10-18** (user duyệt phạm vi và provider Photon; các quyết định G/S/R dưới đây do Orchestrator chốt theo khuyến nghị, user có thể phủ quyết trước khi bắt đầu code)
- Baseline: `main` sau khi merge UI-01 (P0–P2) và chạy `test:e2e` một lượt. Không bắt đầu trước đó vì F1/F2 đụng `plan-place-workspace.tsx` và `expense-dashboard.tsx` mà UI-01 đang sửa.
- Owner: Orchestrator; Task Contracts: `docs/agents/tasks/feat-01-contracts.md`

## 1. Mục tiêu và phạm vi

Ba thay đổi người dùng yêu cầu trước khi release (2026-10-18):

1. **Place search:** tìm địa điểm theo tên khi thêm Place, qua Photon (dữ liệu OSM). Click trên bản đồ và nhập tọa độ tay vẫn giữ.
2. **Settle-up checklist:** mọi member xem danh sách giao dịch cần trả; chỉ người trả hoặc người nhận của giao dịch đó được tick "đã trả" và bỏ tick.
3. **Reduction count:** một dòng "N khoản nợ trực tiếp → M giao dịch" trong Settlement. Không lưu, không thống kê chi tiết.

**Đóng băng tính năng sau FEAT-01:** mọi ý tưởng tính năng mới chờ tới sau M9 (release). M9 chỉ làm hardening, vận hành và sửa lỗi.

Ngoài phạm vi: trả một phần hoặc số tiền tự nhập, thông báo khi có người tick, lịch sử audit, export, gợi ý khi gõ dựa trên lịch sử, cache geocoding trong DB, đổi provider bản đồ nền, mọi hạng mục M9/M10.

## 2. Thay đổi so với quyết định đã khóa

- `docs/02` §"Quyết định thiết kế" #2, `docs/05` settlementService "No persistence", `docs/06` §1 và `docs/03` settlement: **thay** "Không có `SettlementRecord` trong v1" bằng bảng `SettlementPayment` (S1–S8). Lý do cũ (kết quả đổi khi thêm expense sau khi đã đánh dấu) được giải quyết bằng S3: một lần tick là một khoản đã trả thật, được tính vào balance; danh sách giao dịch luôn tính lại từ balance còn lại.
- `docs/01` §5: thêm hai năng lực vào v1 Core (place search, settle-up). Đa tiền tệ, trả một phần vẫn ngoài phạm vi.
- Các doc nguồn được cập nhật trong task FEAT-01-B2 (settlement) và FEAT-01-B1 (place search), không cập nhật trước.

## 3. Quyết định

### Place search (G)

| # | Quyết định |
|---|---|
| G1 | Provider: Photon public endpoint `https://photon.komoot.io/api/`, gọi **từ server** qua route proxy; trình duyệt không gọi Photon trực tiếp. Không dùng Nominatim vì chính sách sử dụng của Nominatim cấm làm autocomplete (gợi ý khi gõ), còn Photon được thiết kế cho việc này. Base URL cấu hình qua env tùy chọn `GEOCODING_BASE_URL` (mặc định Photon) để đổi provider mà không sửa code. |
| G2 | Route: `GET /api/v1/trips/:tripId/place-search?q=&lat=&lon=`. Quyền: User `ACTIVE` là member của Trip, mọi `planMode` (tìm kiếm là thao tác đọc; tạo Place vẫn theo quyền hiện có). |
| G3 | Validation: `q` trim, 3–200 ký tự; `lat`/`lon` tùy chọn, phải đi cùng nhau và trong khoảng hợp lệ (dùng làm location bias = trung bình tọa độ các Place đang active của trip; không có Place thì không gửi). Sai → `400 VALIDATION_ERROR`. |
| G4 | Response `200`: `{ "results": [{ "name", "address", "latitude", "longitude", "category" }] }`, tối đa 5 kết quả. `address` ghép từ các trường Photon có sẵn (street + housenumber, district, city, state, country), `null` nếu trống. `category` lấy từ `osm_value` nếu có, cắt theo giới hạn 80 ký tự của `Place.category`; `name` cắt 160 ký tự; `address` cắt 500 ký tự. Không gửi `lang` để giữ tên địa phương (ví dụ tiếng Việt). |
| G5 | Upstream: timeout 5 s, header `User-Agent: TripShare/<version> (+APP_URL)`; `fetch` với `next: { revalidate: 86400 }` (đã kiểm tra trong `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/fetch.md`). Không thêm Redis hay bảng cache. |
| G6 | Lỗi upstream (timeout, non-2xx, JSON sai) → `503 GEOCODING_UNAVAILABLE` (503 vì `HttpErrorStatus` dùng chung chưa có 502 và FEAT-01 không đổi error envelope); không log raw query kèm danh tính user. |
| G7 | UI: ô tìm kiếm trong dialog thêm Place; gợi ý khi gõ với debounce 350 ms, tối thiểu 3 ký tự, hủy request cũ khi gõ tiếp; điều hướng bằng bàn phím (combobox ARIA). Chọn kết quả → điền tên, địa chỉ, tọa độ, category vào form; user vẫn sửa được trước khi lưu; sau khi lưu bản đồ tự bay tới Place mới như hiện tại. Khi `503`: thông báo ngắn "Search is unavailable — click the map or enter coordinates". |
| G8 | Attribution: bản đồ đã hiển thị "© OpenStreetMap contributors"; thêm dòng nhỏ "Search by Photon" dưới danh sách kết quả. |
| G9 | Rate limit theo user cho route này nằm trong hạng mục rate limit của M9; FEAT-01 chỉ dựa vào auth + debounce. |

### Settle-up (S)

| # | Quyết định |
|---|---|
| S1 | Migration `007_settlement_payment` (thư mục `20261019000000_settlement_payment`): bảng `SettlementPayment { id cuid, tripId, fromUserId, toUserId, amount Decimal(20,4), createdBy, createdAt timestamptz(3) }`. FK `tripId` → Trip `onDelete: Cascade`; `fromUserId`, `toUserId`, `createdBy` → User `onDelete: Restrict`. Raw SQL `CHECK (amount > 0)` và `CHECK ("fromUserId" <> "toUserId")`. Index `(tripId, createdAt DESC, id DESC)`. |
| S2 | Tick = ghi nhận **đúng toàn bộ số tiền** của một giao dịch đang được gợi ý. Không trả một phần, không nhập số tiền tự do. |
| S3 | Settlement tính balance từ Expense/ExpenseSplit **cộng** SettlementPayment: payment `from → to` làm `balance[from] += amount`, `balance[to] -= amount`. Expense sửa/thêm sau khi tick có thể sinh giao dịch mới, kể cả chiều ngược lại; đó là kết quả kế toán đúng. |
| S10 | **Danh sách ổn định (user chọn 2026-10-18):** greedy chạy lại từ đầu sau mỗi payment làm các dòng khác đổi người nhận trong ~4,5% lần tick (chạy thử 76.042 lần). Vì vậy danh sách gợi ý = greedy trên balance chỉ từ Expense, rồi phát lại payment theo thời gian: payment khớp một dòng thì bỏ dòng đó, không khớp (expense đã đổi) thì tính lại từ balance tại thời điểm đó. Khi expense không đổi, tick một dòng chỉ làm dòng đó biến mất. Chi tiết và property test: plan 24 §1.3, §1.6. |
| S4 | `POST /api/v1/trips/:tripId/settlement/payments` body `{ fromUserId, toUserId, amount }`. Người gọi phải là User `ACTIVE`, member hiện tại của Trip, và là `fromUserId` hoặc `toUserId`; nếu không → `403 FORBIDDEN`. Trong cùng transaction (khóa hàng Trip `FOR UPDATE` để tuần tự hóa với lần tick khác và với đổi currency), server tính lại settlement; nếu `(from, to, amount)` không khớp chính xác một giao dịch gợi ý hiện tại → `409 SETTLEMENT_CHANGED` (client tải lại). Thành công → `201` trả payment DTO. Không phụ thuộc `planMode`. |
| S5 | `DELETE /api/v1/trips/:tripId/settlement/payments/:paymentId` (bỏ tick): chỉ `fromUserId` hoặc `toUserId`, User `ACTIVE`, member hiện tại. Xóa vật lý, `204`. Payment không thuộc Trip → `404 SETTLEMENT_PAYMENT_NOT_FOUND`. Không có sửa payment. |
| S6 | `GET /api/v1/trips/:tripId/settlement` mở rộng (thêm trường, không đổi trường cũ): `payments: [{ id, fromUserId, toUserId, amount, createdBy, createdAt }]` mới nhất trước, và `reduction` (R1). Mọi member xem được. |
| S7 | Đổi currency của Trip bị chặn khi đã có Expense **hoặc** SettlementPayment (`409 TRIP_CURRENCY_LOCKED`, mở rộng guard hiện có). |
| S8 | Payment không được publish và không được clone (allowlist hiện có đã loại; thêm assertion trong test privacy/clone). Xóa Trip cascade payment. User `DELETED`/`BANNED` và member rời/bị xóa giữ nguyên payment lịch sử, giống Expense. Giao dịch gợi ý có một bên đã rời trip vẫn tick được bởi bên còn lại nếu bên đó là member hiện tại. |
| S9 | UI (tab Expenses, khối Suggested transfers): mỗi giao dịch hiện ô tick; ô tick chỉ bật cho người trả/người nhận, người khác thấy trạng thái chỉ-đọc. Khối "Paid" liệt kê payment (ai → ai, số tiền, ai tick, khi nào) và nút bỏ tick cho hai bên liên quan. `409` → tải lại settlement và báo "Balances changed, please check again". Group balances phản ánh payment. |

### Reduction count (R)

| # | Quyết định |
|---|---|
| R1 | `reduction: { directCount, simplifiedCount }` trong settlement DTO. `directCount` = `countBaselineObligations` hiện có (mỗi split khác người trả với số tiền > 0 là một khoản nợ trực tiếp, đúng định nghĩa `docs/06` §11). `simplifiedCount` = số giao dịch thuật toán sinh ra **chỉ từ Expense**, không tính payment, để con số không đổi khi mọi người tick dần. |
| R2 | UI hiện một dòng khi `directCount > simplifiedCount`: "Simplified from N direct debts to M transfers". Không hiện phần trăm, biểu đồ hay lịch sử. |

## 4. DAG và thứ tự

```text
FEAT-01-O1 Freeze (tài liệu này + contracts)                    [ORCHESTRATOR] ✓
 ├─ FEAT-01-B1 Place search backend (route, service, env)       [BACKEND]
 │   └─ FEAT-01-F1 Place search UI                              [FRONTEND]
 └─ FEAT-01-B2 SettlementPayment migration + service + API      [BACKEND, exclusive schema owner]
     └─ FEAT-01-F2 Settle-up checklist + reduction line UI      [FRONTEND]
F1 + F2
 └─ FEAT-01-V1 Independent verification                         [VERIFIER]
     └─ FEAT-01-O2 Gates (kể cả integration + E2E), docs, báo cáo [ORCHESTRATOR]
          └─ M9
```

- B1 và B2 có tập file rời nhau và có thể chạy song song trong hai worktree; B2 là owner duy nhất của `prisma/**` và `src/generated/**`, B1 là owner duy nhất của `src/shared/env/**` và `.env.example`.
- F1 và F2 rời nhau (planning UI vs expenses UI) và có thể song song sau khi backend tương ứng merge.
- Merge theo thứ tự: B2 → B1 → F2 → F1 (B2 trước vì có migration).

## 5. Kiểm chứng

- Mỗi task: skill `gates` mode `full`; B1/B2 thêm `test:integration` trên `tripshare_test`.
- B2: migration chạy được trên DB trống và trên schema `006`; không reset `tripshare_dev`.
- Không gọi Photon thật trong test tự động; mock `fetch` tại biên service. Một lần smoke thủ công với Photon thật trong O2, ghi kết quả.
- O2: `test:e2e` sau khi xác nhận DB đích bằng `node scripts/check-test-db.mjs`; thêm E2E cho tick/bỏ tick giữa hai user và cho tìm-chọn-lưu Place (Photon mock qua `page.route` hoặc env base URL trỏ tới stub).

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Photon public bị throttle hoặc ngừng | Proxy server + env base URL để đổi provider; UI vẫn cho click bản đồ |
| Hai người tick cùng lúc hoặc tick trong lúc có người sửa expense | Khóa Trip `FOR UPDATE` + so khớp giao dịch gợi ý hiện tại, `409 SETTLEMENT_CHANGED` |
| Payment làm balance không còn tổng bằng 0 | Invariant hiện có (`invalidAccounting`) vẫn áp dụng sau khi cộng payment; thêm unit test |
| Đổi currency sau khi có payment làm sai số | S7 |
| Lộ payment qua publish/clone | Allowlist hiện có + assertion mới trong test |
