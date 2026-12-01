# Đợt I — Sửa điểm trong lịch trình, nút Add expense, lọc Explore theo số người và mức chi

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Ba việc user yêu cầu ngày 2026-12-01:
  - (1) Sửa một điểm trong lịch trình đang khó hiểu: khối `<details>` "Reorder and edit" có 4 mũi tên, ô giờ hiện AM/PM, ghi chú lúc nào cũng mở.
  - (2) Nút "Add expense" khó thấy. Dropdown "Choose a saved place" không có lựa chọn thêm địa điểm mới.
  - (3) Explore cần lọc theo **số người** và **mức chi** (low/medium/high). Mức chi tính từ tổng chi của chuyến; chỉ công khai con số tổng.
- User chốt ngày 2026-12-01: theo đúng mọi khuyến nghị ở mục 2. Riêng I-D7: Save/Cancel là đủ, không thêm hộp "Bạn chắc chứ?".
- Cách làm gồm bốn task:
  - **I1 backend:** migration và 6 cột trên `PublicPlan`; tính tiền lúc publish; thêm bộ lọc `people`/`spend` cho danh sách.
  - **I2 frontend lịch trình:** mỗi điểm có chế độ xem và chế độ Edit với Save/Cancel; bộ chọn địa điểm có tìm kiếm; ô giờ 24h; dòng "Add a new place…".
  - **I3 frontend Explore + Publish:** chip lọc, dòng chi phí trên card và trang chi tiết, ô "Show total cost" trong form Publish.
  - **I4 frontend Expenses:** nút Add expense nằm trong ô Group total.
- Một migration: thêm cột và enum, backfill `groupSize`. Phải áp lên Neon **production trước khi push**. Không thêm dependency, không thêm dịch vụ.
- Song ngữ Anh/Việt **không** thuộc đợt này: xem plan 39 (Wave J), làm sau khi đợt này gộp xong.
- Ước lượng: I1 1,5 ngày; I2 2,5 ngày; I3 1 ngày; I4 0,5 ngày; V1 + O2 0,5 ngày. Tổng khoảng **6 ngày** (ước tính, chưa đo).
- Trạng thái: **FROZEN 2026-12-01** (user duyệt bản plan). Task Contracts: `docs/agents/tasks/wi-contracts.md`. Ban đầu định chạy lần lượt trên một nhánh; theo yêu cầu "làm nhanh" của user, I2, I3, I4 được **code song song** trong worktree riêng (`wave-i/i2`, `i3`, `i4`), chỉ chạy test theo file; các bước nặng (gate đầy đủ, build, E2E) chạy một lượt sau khi gộp.
- **CLOSED 2026-12-01 (mục 7).** I1 `cf059d6`, I4 `99da1aa`, I3 `8cb58cc`, I2 `2444c09`. Orchestrator sửa thêm: nút ở chế độ tối (`3db80e0`, `bf0098b`, `f69e96f`) theo yêu cầu user, form Edit ở 390 px (`0189d28`). Gộp `main` `8f1ddaa`, sửa test CI `66f8940`. Push và deploy; production chạy bản mới từ 22:35. User áp migration lên Neon trước push.
- Chưa làm: kiểm tra độc lập V1 (bỏ để làm nhanh, user đồng ý), kiểm production khi đã đăng nhập (Edit/Save, Publish với "Show total cost"), điện thoại thật.

- Task family: WI. Owner: Orchestrator. Nhãn: **[Đã xác minh trong repo]** (`main` @ `d5f56c8`), **[Đã xác minh trong docs]** (`node_modules/next/dist/docs`), **[Khuyến nghị]**, **[User đã chốt]**, **[Ước lượng]**.

## 1. Mục tiêu và phạm vi

**Trong phạm vi:**
- Danh sách điểm của một ngày trong trang Plan (`CollaborativePlanWorkspace`), bộ chọn địa điểm của ngày, luồng "Add place" khi gọi từ một ngày.
- Đầu trang Expenses.
- `publishPlan` / `getTripPublication` / `listPublicPlans` / `getPublicPlan`, cùng DTO, validation và route của chúng.
- Trang `/discover`, card plan, trang `/plans/[publicPlanId]`, form Publish.
- Schema và migration `PublicPlan`; test và docs liên quan.

**Ngoài phạm vi:**
- Dịch giao diện (plan 39).
- Tỷ giá thật qua API.
- Hiện từng khoản chi trên plan công khai.
- Lọc theo khoảng tiền tự nhập.
- Kéo thả trên điện thoại (thay bằng ô Ngày/Thứ tự, xem I-D6).
- Đổi theme token hay `Button` dùng chung.
- Sửa seed mẫu để có dữ liệu chi phí.

**Không được động vào:** ba file user đang sửa dở ở `D:/tripshare` (`src/shared/ui/button.tsx`, `src/modules/expenses/ui/settle-up.tsx`, `src/app/ui-kit/page.tsx`). Mọi task chạy trong worktree riêng, nên các file này không bị ảnh hưởng. Merge vào `main` chỉ được làm khi diff của đợt không chạm ba file đó.

## 2. Quyết định

| #    | Câu hỏi | Quyết định | Nguồn |
| ---- | ------- | ---------- | ----- |
| I-D1 | Mức chi tính theo gì? | Tiền **mỗi người mỗi ngày**, đổi ra VND. LOW < 800.000; MEDIUM từ 800.000 đến 2.500.000 (tính cả hai đầu); HIGH > 2.500.000. | [User đã chốt] |
| I-D2 | Trip dùng đồng tiền khác VND | Dùng bảng tỷ giá tĩnh trong code (mục 4.1) cho các đồng phổ biến. Đồng không có trong bảng thì vẫn công khai tổng tiền, nhưng `tier = null` ("Chưa rõ") nên không hiện khi lọc theo mức chi. | [User đã chốt] |
| I-D3 | Công khai tổng tiền | Form Publish có ô **"Show total cost"**, **mặc định bật** với lần publish mới. Tắt thì server không lưu số tiền và mức chi (để `null`). Số người luôn công khai, vì chỉ là một con số, không có tên. | [User đã chốt]; số người luôn công khai: [Khuyến nghị] |
| I-D4 | Nhóm số người | `1` · `2` · `3-5` · `6+` | [User đã chốt] |
| I-D5 | Ngôn ngữ | Thuộc plan 39, không làm ở đây. | [User đã chốt] |
| I-D6 | Bỏ 4 mũi tên di chuyển | Bỏ hẳn khối `<details>`. Trong chế độ Edit có ô **Day** (chuyển sang ngày khác) và ô **Position** (thứ tự trong ngày), áp dụng khi bấm Save. Lý do: hiện chỉ một ngày được render, và kéo thả không chạy trên điện thoại, nên đây là cách duy nhất để đổi ngày hoặc đổi thứ tự trên mobile và bằng bàn phím. Kéo thả trên desktop giữ nguyên. | [User đã chốt] |
| I-D7 | Xác nhận khi lưu | Mọi thay đổi trong Edit (địa điểm, giờ, ghi chú, ngày, thứ tự) chỉ được ghi vào bản Yjs khi bấm **Save**. **Cancel** hoặc Esc thì bỏ. Không có hộp xác nhận thứ hai. | [User đã chốt] |
| I-D8 | Chia đợt | Wave I gồm mục 3 và 4 rồi mục 1 của yêu cầu. Wave J làm i18n. | [User đã chốt] |
| I-D9 | Bấm vào tên địa điểm ở chế độ xem | Giữ như cũ: mở bảng chi tiết địa điểm và bản đồ. Muốn đổi địa điểm thì vào Edit. Bấm vào **giờ** thì mở Edit và đưa con trỏ vào ô giờ. Điểm chưa có giờ hiện link "+ Add time". | [Khuyến nghị] (user yêu cầu bấm thẳng vào giờ để nhập) |
| I-D10 | Chọn địa điểm cho một ngày | Thay `<select>` + nút "Add to day" bằng **bộ chọn có tìm kiếm**: chọn một địa điểm là thêm ngay vào cuối ngày. Dòng cuối là **"＋ Add a new place…"**: mở sheet Add place; lưu xong thì tự thêm vào ngày đó. Đóng sheet mà không lưu thì không thêm gì. | [Khuyến nghị] |
| I-D11 | Vị trí nút Add expense | Nằm trong ô **Group total**, ngay dưới "N expenses recorded", rộng hết ô trên mobile. Khi chưa có khoản chi, phần trống cũng có nút này. **Không** dùng nút nổi, vì góc phải dưới đã có nút trợ lý AI (`assistant-launcher.tsx:17`, `fixed bottom-4 right-4`). | [Khuyến nghị]; đổi so với đề xuất trong chat, cần user xem |
| I-D12 | Plan đã publish trước đợt này | Migration backfill `groupSize` bằng số thành viên hiện tại của trip gốc. Phần chi phí để `null` cho tới khi owner publish lại. | [Khuyến nghị] |

## 3. Hiện trạng [Đã xác minh trong repo]

**Trang Plan**
- `src/modules/planning/ui/collaborative-plan-workspace.tsx` (418 dòng): mỗi lần chỉ render ngày đang chọn (`:124`).
  - Mỗi điểm có: tay nắm kéo `draggable` (chỉ desktop, `:202`); tên địa điểm là nút gọi `onPlaceSelect` (`:214`).
  - Có ô ghi chú `textarea` lưu khi `onBlur` (`:232`) và nút xóa.
  - Khối `<details>` "Reorder and edit" (`:266`) chứa 4 mũi tên `movePlanItem` và `Input type="time"` lưu khi `onBlur` (`:345`). Trình duyệt tự hiện AM/PM theo ngôn ngữ máy.
  - Chọn địa điểm cho ngày bằng `<select>` "Choose a saved place" và nút "Add to day" (`:382`–`:409`).
- `src/modules/planning/domain/yjs-mutations.ts`: có `addPlanItem`, `removePlanItem`, `movePlanItem` (tạo lại item ở vị trí mới, giữ `placeId/notes/startTime`), `setPlanItemNotes`, `setPlanItemStartTime`. **Chưa có** hàm đổi `placeId`.
- Định dạng giờ được kiểm bằng `^([01]\d|2[0-3]):[0-5]\d$`, ở `collaboration/domain/yjs-document.ts:46` và `community/domain/validation.ts:87`.
- `plan-place-workspace.tsx`:
  - `openCreate()` (`:198`) mở sheet "Add place".
  - `savePlace` (`:219`) POST địa điểm rồi `setPlaces`.
  - `RealtimePlanBoundary` (`:380`) chỉ nhận `places`, `onPlaceSelect`, `onRouteChange`.
- E2E dùng các nhãn cũ:
  - `plan-flow.spec.ts:213` ("Add to day"), `:216` ("Move to next day").
  - `community-flow.spec.ts:219`–`:222` và `:455` ("Start time").

**Trang Expenses**
- `src/modules/expenses/ui/expense-dashboard.tsx:378`: nút "Add expense" nằm riêng cạnh tiêu đề "Shared expenses". Ô "Group total" ở `:385`.
- Có test theo tên nút: `expense-dashboard.test.tsx:34`, `:228`, `:413`; `expense-flow.spec.ts:96`, `:147`.

**Publish và Explore**
- `PublicPlan` (`prisma/schema.prisma:242`) chỉ có `durationDays`; không lưu số người hay tiền.
- `publishPlan` (`public-plan-service.ts:302`) chạy trong transaction: đọc snapshot rồi upsert.
- `publishPlanSchema` (`validation.ts:18`) là `.strict()`, chỉ có `title/description/destination`.
- `listPublicPlans` dùng SQL thô, có điều kiện `durationDays` (`:427`). `publicPlanListQuerySchema` (`validation.ts:40`) là `.strict()`. Route `src/app/api/v1/public-plans/route.ts` và trang `src/app/discover/page.tsx` cùng parse schema này.
- `PublicPlanListItemDto` (`dto.ts:51`); `PublicPlanDetailDto extends` nó (`:113`); `PublicPlanManagementDto` (`:33`).
- Integration test kiểm **đúng tập khóa** của DTO, nên phải chạy lại toàn bộ integration.
- `Expense.amount` là `Decimal(20,4)`, cùng tiền tệ với `Trip.currency`. Trip chấp nhận mọi mã ISO 4217 (`trips/domain/validation.ts:8`).
- Module `community` xếp trên `expenses`, nên được import `@/modules/expenses/domain/money` (`decimalToMinorUnits`, `currencyPrecision`).
- Bộ lọc Explore là link do server render (`buildDiscoverHref`, `discover.tsx:141`), không cần JS. Trang `/plans/[publicPlanId]` là trang tĩnh ISR và đã được revalidate khi publish (`revalidatePublicPlanPage`).

## 4. Thiết kế

### 4.1 I1 — backend chi phí và số người (BACKEND)

**Schema** (một migration `20261201000000_public_plan_spend`):

```prisma
enum PublicPlanSpendTier {
  LOW
  MEDIUM
  HIGH
}

model PublicPlan {
  // …cột cũ giữ nguyên
  groupSize              Int?
  showSpend              Boolean              @default(false)
  spendCurrency          String?              @db.VarChar(3)
  spendTotalMinor        BigInt?
  spendPerPersonDayMinor BigInt?
  spendTier              PublicPlanSpendTier?

  @@index([status, spendTier, publishedAt(sort: Desc), id(sort: Desc)])
  @@index([status, groupSize, publishedAt(sort: Desc), id(sort: Desc)])
}
```

- `showSpend` trong DB mặc định `false`, vì các plan cũ chưa từng đồng ý công khai. Request mới thì mặc định `true` (xem dưới).
- Migration có thêm một câu backfill (I-D12):
  ```sql
  UPDATE "PublicPlan" p
  SET "groupSize" = (SELECT count(*) FROM "TripMember" m WHERE m."tripId" = p."sourceTripId")
  WHERE p."sourceTripId" IS NOT NULL;
  ```

**Domain thuần, file mới `src/modules/community/domain/spend.ts` (+ test):**
- `SPEND_TIER_THRESHOLDS_VND = { lowBelow: 800_000, highAbove: 2_500_000 }`.
- `SPEND_RATES_TO_VND` [Ước lượng, chỉ để xếp mức; cập nhật tay; ghi ngày trong comment]:
  | Mã | Tỷ giá ra VND |
  | -- | ------------- |
  | VND | 1 |
  | USD | 26.000 |
  | EUR | 28.000 |
  | GBP | 33.000 |
  | JPY | 170 |
  | KRW | 18 |
  | CNY | 3.600 |
  | THB | 750 |
  | SGD | 19.500 |
  | MYR | 5.800 |
  | AUD | 17.000 |
  | TWD | 800 |
  | HKD | 3.300 |
  | IDR | 1,6 |
- `perPersonPerDayMinor(totalMinor: bigint, groupSize: number, days: number): bigint | null`: chia nguyên (làm tròn xuống). Trả `null` nếu `groupSize < 1` hoặc `days < 1`.
- `spendTierFor(currency, perPersonPerDayMinor): PublicPlanSpendTier | null`: đổi minor sang major theo `currencyPrecision`, nhân tỷ giá, so ngưỡng. Đồng không có trong bảng thì trả `null`.
- `PEOPLE_FILTERS = ["1", "2", "3-5", "6+"] as const`; `SPEND_FILTERS = ["low", "medium", "high"] as const`.

**Server, trong transaction của `publishPlan`** (sau `authoritativeSnapshot`):
- `groupSize` = `tripMember.count({ where: { tripId } })`.
- Nếu `input.showSpend`:
  - `aggregate _sum amount` của `Expense` theo `tripId`. Không cộng `SettlementPayment`, vì đó là tiền chuyển cho nhau, không phải tiền chi.
  - Tổng bằng 0 (chưa có khoản chi) thì cả 4 cột spend là `null`.
  - Ngược lại, lưu `spendCurrency = trip.currency`, `spendTotalMinor`, `spendPerPersonDayMinor` (với `days = snapshot.days.length`), `spendTier`.
- Nếu `!input.showSpend`: 4 cột spend là `null`.
- Luôn lưu `showSpend = input.showSpend`.
- Publish lại thì tính lại từ đầu.

**Validation (hợp đồng chung, đóng băng ở O1):**
- `publishPlanSchema` thêm `showSpend: z.boolean().default(true)`.
- `publicPlanListQuerySchema` thêm `people: z.enum(PEOPLE_FILTERS).optional()` và `spend: z.enum(SPEND_FILTERS).optional()`.
- Route `GET /api/v1/public-plans` và `src/app/discover/page.tsx` truyền thêm hai khóa này.

**SQL lọc** (thêm vào `conditions` cạnh `durationDays`):
- `people`: `= 1` | `= 2` | `BETWEEN 3 AND 5` | `>= 6`.
- `spend`: `p."spendTier" = 'LOW'|'MEDIUM'|'HIGH'`.
- Hàng có giá trị `null` tự bị loại khỏi kết quả. Cursor không đổi.

**DTO (hợp đồng chung, đóng băng ở O1):**

```ts
export type PublicPlanSpendTier = "LOW" | "MEDIUM" | "HIGH";
export interface PublicPlanSpendDto {
  tier: PublicPlanSpendTier | null; // null: currency has no rate (I-D2)
  currency: string; // Trip currency at publish time
  total: string; // canonical decimal string
  perPersonPerDay: string; // canonical decimal string, rounded down
}
// PublicPlanListItemDto (and therefore PublicPlanDetailDto) gain:
groupSize: number | null;
spend: PublicPlanSpendDto | null; // null when hidden, no expenses, or published before Wave I
// PublicPlanManagementDto gains:
groupSize: number | null;
showSpend: boolean;
spend: PublicPlanSpendDto | null;
```

**File của I1:**
- `prisma/schema.prisma`, `prisma/migrations/20261201000000_public_plan_spend/`
- `community/domain/{spend,spend.test,validation,dto}.ts`
- `community/server/public-plan-service.ts`
- `src/app/api/v1/public-plans/route.ts`, `src/app/api/v1/trips/[tripId]/publication/route.ts` (nếu cần đổi)
- `src/test/integration/public-plan.integration.test.ts` và mọi integration test kiểm tập khóa DTO

**Test cần có:**
- Publish có hoặc không có khoản chi.
- `showSpend: false` thì không lưu tiền.
- Đồng tiền ngoài bảng thì `tier` là `null`.
- Publish lại thì tính lại.
- Lọc `people=3-5`, `spend=medium`, và hai bộ lọc cùng lúc với `sort=likes`.
- Body cũ (không có `showSpend`) vẫn hợp lệ.

### 4.2 I2 — sửa điểm trong lịch trình (FRONTEND, planning)

**Chế độ xem** (mọi người):

```
⠿  07:00                                   [✎ Edit] [🗑]
   Hồ Hoàn Kiếm
   Sightseeing
   Đi bộ một vòng hồ buổi sáng, xem người dân tập thể dục.
```

- Giờ là một nút: bấm vào thì mở Edit và focus ô giờ. Chưa có giờ thì hiện "+ Add time".
- Tên vẫn mở chi tiết địa điểm (I-D9).
- Ghi chú hiện dạng chữ, không còn là ô nhập.
- Người chỉ xem: không có Edit, không có xóa, không bấm được vào giờ.

**Chế độ Edit** (thay cho dòng xem, mỗi lúc chỉ một điểm được Edit):

```
Place     [ Hồ Hoàn Kiếm               ▾ ]   ← bộ chọn có tìm kiếm
Time      [ 07:00 ]   24h, để trống = không có giờ
Note      [ Đi bộ một vòng hồ…            ]
Day       [ Day 1 · Mon 8 Dec ▾ ]   Position [ 1 of 4 ▾ ]
                                   [Cancel]  [Save]
```

- **Ô giờ:** `<input type="text" inputMode="numeric" placeholder="HH:MM">`, tự chèn dấu ":".
  - Hàm thuần `parsePlanTime` hiểu `7` → `07:00`, `730` → `07:30`, `7:5` → `07:05`, `1930` → `19:30`.
  - Không hiểu được thì báo lỗi dưới ô và khóa Save.
  - Không dùng `type="time"`, vì không ép được 24h (xem hiện trạng).
- **Lưu và hủy:**
  - Save gọi một hàm mới `updatePlanItem(document, itemId, { placeId, startTime, notes, dayId, index })` trong **một** `document.transact`. Hàm đặt các trường trước, rồi gọi `movePlanItem` nếu ngày hoặc thứ tự đổi.
  - Cancel hoặc Esc thì bỏ bản nháp và trả focus về nút Edit.
  - Nếu trong lúc sửa, người khác xóa điểm này: hiện "This stop was removed by someone else." và đóng chế độ Edit.
  - Hai người cùng sửa một điểm: người Save sau ghi đè ("last write wins"), như hiện nay.
- **Bộ chọn địa điểm `SavedPlacePicker`** (dùng chung cho Edit và cho dòng "thêm vào ngày"):
  - Theo mẫu combobox của ARIA: gõ để lọc theo tên, mỗi lựa chọn hiện tên và loại/địa chỉ.
  - Dùng được bằng bàn phím (↑↓, Enter, Esc). Dòng cuối là "＋ Add a new place…".
  - Dựng giống `destination-combobox.tsx` để đồng nhất hành vi.
- **Dòng "thêm vào ngày"** (I-D10): `SavedPlacePicker` với nhãn "Add a place to Day N". Chọn là gọi `addPlanItem` ngay. Bỏ nút "Add to day".
- **Luồng "Add a new place…"**, từ trong ra ngoài:
  - `CollaborativePlanWorkspace` gọi `onRequestNewPlace(dayId)`.
  - `RealtimePlanBoundary` chuyển tiếp lên.
  - `PlanPlaceWorkspace` lưu `pendingDayId` và gọi `openCreate()`.
  - Khi `savePlace` tạo xong, truyền xuống `pendingAddition = { dayId, placeId }`.
  - Workspace gọi `addPlanItem`, rồi `onPendingAdditionHandled()`.
  - Đóng sheet thì xóa `pendingDayId`.
  - Trong Edit, chọn "Add a new place…" thì địa điểm mới được điền vào ô Place của bản nháp, không thêm thành điểm mới.
- **Mã và giao diện:**
  - Tách mỗi điểm thành component riêng `plan-item-row.tsx` để file workspace ngắn lại.
  - Bỏ import `ArrowUp/Down/Left/Right` và khối `<details>`.
  - Bản xem trước chỉ đọc của G3 (`plan-preview.tsx`) dùng cùng dòng xem (`readOnly`), để giao diện không nhảy khi realtime kết nối.
  - Làm đẹp: dùng skill `impeccable`, theo motif vé của UI-02 (mục 9 của plan 28).
  - Vùng chạm ≥ 44 px. Khi Edit mở, cuộn điểm vào tầm nhìn.

**File của I2:**
- `src/modules/planning/domain/yjs-mutations.ts` (+ test): `setPlanItemPlace`, `updatePlanItem`.
- `src/modules/planning/domain/plan-time.ts` (+ test): `parsePlanTime`.
- `src/modules/planning/ui/{plan-item-row,plan-item-editor,saved-place-picker,plan-time-field}.tsx` (+ test).
- `src/modules/planning/ui/{collaborative-plan-workspace,realtime-plan-boundary,plan-place-workspace,plan-preview}.tsx` (+ test có sẵn).
- `src/test/e2e/plan-flow.spec.ts`, `src/test/e2e/community-flow.spec.ts` (chỉ các dòng ở mục 3).

### 4.3 I3 — Explore, chi tiết plan, form Publish (FRONTEND, community; phụ thuộc I1)

- **`/discover`:** dưới ô tìm kiếm thêm hai hàng chip là link, theo kiểu link của `buildDiscoverHref`:
  - **People:** Any · Solo · 2 · 3–5 · 6+
  - **Budget:** Any · Budget · Mid-range · Premium
  - Chip đang chọn có `aria-current`. Bộ lọc đang bật hiện trong hàng "đang lọc" có nút xóa từng cái (như `durationDays`).
  - `hasActiveFilters` tính cả hai bộ lọc mới.
  - Trạng thái trống khi lọc: "No plans match these filters yet. Plans published before December 2026 have no budget until their owner republishes." (chữ cuối do I3 viết, ngắn hơn cũng được).
- **Card plan:**
  - Có cả hai: "4 people · ~₫1.2M per person/day".
  - Chỉ có số người: "4 people".
  - `tier` là `null` thì vẫn hiện số tiền theo `currency`, chỉ là không lọc được.
  - Số gọn dùng `Intl.NumberFormat(..., { notation: "compact" })` trong một helper mới của `community/ui` (không sửa `shared/money`).
- **Trang chi tiết** `public-plan-detail.tsx`: hàng thông số thêm "Group of 4" và "Total ₫18.4M · ~₫1.2M per person/day". Kèm nhãn mức chi "Budget / Mid-range / Premium" nếu có `tier`.
- **Form Publish** (`publication-management.tsx`):
  - Thêm checkbox "Show total cost" kèm mô tả "Shows the group total and cost per person per day. Individual expenses stay private."
  - Ô được bật sẵn ở lần publish đầu; các lần sau lấy giá trị `showSpend` đang lưu.
  - Gửi `showSpend` trong body.
  - Sau khi publish, hiện số đã công khai (`spend`) hoặc "No expenses recorded yet".

**File của I3:**
- `community/ui/explore/discover.tsx` (+ test)
- `src/app/discover/page.tsx`
- `community/ui/detail/public-plan-detail.tsx` (+ test)
- `community/ui/publication/publication-management.tsx` (+ test)
- file mới `community/ui/spend-label.tsx` (+ test)
- `src/test/e2e/publication-flow.spec.ts`: một bước bật hoặc tắt "Show total cost" và lọc trên `/discover`

### 4.4 I4 — nút Add expense (FRONTEND, expenses)

- Bỏ nút cạnh tiêu đề. Nút chính `size="lg"` có icon `Plus` nằm trong ô Group total, dưới dòng "N expenses recorded"; trên mobile rộng hết ô, trên desktop rộng theo chữ.
- Danh sách trống thì phần trống có một nút "Add the first expense", mở cùng dialog.
- Tên truy cập vẫn là "Add expense", nên test cũ giữ nguyên selector. Nếu có hai nút cùng tên trên một trang, sửa test cho đúng.
- Không đổi `Button` dùng chung hay token. Nếu nút trong ô vẫn không đạt tương phản (chữ < 4,5:1, viền so với nền ô < 3:1) ở chế độ sáng hoặc tối thì **dừng và báo**.

**File của I4:** `src/modules/expenses/ui/expense-dashboard.tsx` (+ test), `src/test/e2e/expense-flow.spec.ts` (chỉ khi selector phải đổi).

## 5. Task và thứ tự

| Task | Vai trò | Phụ thuộc | Worktree / nhánh | Ghi chú |
| ---- | ------- | --------- | ---------------- | ------- |
| O1 | Orchestrator | — | `main` | Đóng băng DTO/validation ở mục 4.1. Viết `docs/agents/tasks/wi-contracts.md` từ `_template.md`. Tạo nhánh `wave-i/wi`. |
| I1 | backend | O1 | `wave-i/i1-spend` | Sở hữu `prisma/**` và DTO/validation của community. Chạy migration trên DB test. Toàn bộ integration. |
| I4 | frontend | O1 | `wave-i/i4-expense-cta` | Độc lập, chạy song song với I1 được (khác file). |
| I2 | frontend | O1 | `wave-i/i2-plan-edit` | Độc lập với I1. Chỉ dùng DB test **sau** I1 (E2E). |
| I3 | frontend | I1 đã gộp | `wave-i/i3-explore` | Dùng DTO của I1. |
| V1 | verifier | I1–I4 đã gộp | `wave-i/wi` | Toàn bộ gate, toàn bộ integration, build, E2E, chụp màn hình. |
| O2 | Orchestrator | V1 PASS | `main` | User áp migration lên Neon production. Merge, rồi push (push là deploy). Kiểm production. Chạy `plan-closeout`. |

- Thứ tự commit trên `wave-i/wi`: I1 → I4 → I2 → I3. Các tên nhánh trong bảng chỉ để tham khảo; thực tế dùng một nhánh, xem TL;DR.
- Máy chỉ chạy một việc nặng mỗi lúc, nên test chạy tuần tự (Vitest `--maxWorkers=2`, mỗi lệnh E2E một spec).
- DB test: I1, rồi I2, rồi I3. Mỗi lần kiểm bằng `node scripts/check-test-db.mjs`.
- Sau khi gộp I1: `corepack pnpm db:generate` ở `D:/tripshare`.

**Kiểm tra của V1:**
- `gates` đầy đủ, có build và integration.
- E2E: `plan-flow`, `community-flow`, `publication-flow`, `expense-flow`.
- Kiểm tay bằng Playwright:
  - Edit → đổi địa điểm, giờ `1930`, chuyển sang Day 2, Save. Tab thứ hai thấy thay đổi.
  - Cancel không đổi gì.
  - "Add a new place…" thêm đúng vào ngày đang chọn.
  - Lọc `people` + `spend` trên `/discover`.
  - Owner tắt "Show total cost" thì trang công khai không còn số tiền.
- Chụp ở 1440 px và 390 px, sáng và tối: dòng xem, chế độ Edit, bộ chọn đang mở, chip lọc, card, ô Group total. Đo canh lề theo memory "Verify visual alignment".

## 6. Rủi ro

- **R1:** quên áp migration lên production trước khi push thì `/discover` lỗi 500. Có quy tắc ở STATUS; O2 kiểm `migrate status` trước.
- **R2:** đổi DTO thì integration kiểm khóa sẽ fail. I1 sửa các test đó; V1 chạy toàn bộ integration.
- **R3:** tỷ giá tĩnh lệch theo thời gian, plan ở gần ngưỡng có thể nhảy mức. Chấp nhận vì chỉ để lọc thô; có ngày cập nhật trong comment.
- **R4:** owner bật "Show total cost" mà thành viên không được hỏi. User đã chấp nhận (I-D3). Mô tả bên cạnh checkbox nói rõ những gì được công khai.
- **R5:** Save trong lúc người khác đang kéo cùng điểm. `updatePlanItem` tìm theo `id` trong cùng transaction; không tìm thấy thì báo và đóng Edit. Test unit cho trường hợp này.
- **R6:** combobox tự viết dễ sai về trợ năng. Cần test bàn phím trong unit test; V1 thử bằng bàn phím thật.
- **R7:** plan cũ không có chi phí nên lọc theo mức chi ra ít kết quả lúc đầu. Thông báo ở trạng thái trống (4.3). Owner publish lại là có.

## 7. Kết quả

| Task | Kết quả | Bằng chứng |
| ---- | ------- | ---------- |
| I1 | 6 cột + enum, tính tiền khi publish, lọc `people`/`spend`, DTO mới | `cf059d6`; unit 117 file / 1088 test; integration 276/276 (lần 2; lần 1 fail 1 test kiểm khóa DTO, đã sửa); build; migration áp lên test và dev ở máy, dev có 15 plan được backfill đúng |
| I4 | Nút Add expense trong ô Group total; nút "Add the first expense" khi trống | `99da1aa`; test file 20/20 |
| I3 | Chip People/Budget, dòng chi phí trên card/chi tiết, ô "Show total cost" | `8cb58cc`; test 4 file / 79 |
| I2 | Dòng xem + Edit (Place, Time 24h, Note, Day, Position), Save/Cancel, bộ chọn có "Add a new place…" | `2444c09`; test 7 file / 72 |
| Chế độ tối | Nền nút chính `#3d6aea` (chữ 4,72:1, nền 3,1–3,9:1); nút xóa coral `#f26749` chữ tối; token `--control-selected-edge` cho ô đang chọn (4,8:1) | `3db80e0`, `bf0098b`, `f69e96f`; test `globals-css` thêm kiểm `--primary-fill` ≥ 3:1; quét Playwright 15 trang + hộp thoại ở chế độ tối: không lỗi chữ nào, 3 nhóm nút chọn ở 1,09:1 → đã sửa |
| Bố cục 390 px | Ô Day bị cắt chữ → Day/Position xếp dọc dưới 420 px | `0189d28`; ảnh chụp 1440/390 sáng/tối |

- Gate trên `wave-i/wi` (trước khi gộp): typecheck, lint, format, toàn bộ unit, client boundary (66 file, 0 rò rỉ), số import ngược 1/1, build: PASS. E2E `expense-flow`, `plan-flow`, `publication-flow` PASS; `community-flow` PASS khi chạy lại. Lần đầu cả 4 fail vì server nguội; lần sau `community-flow` fail vì spec ghi cứng `origin: localhost:3000` trong khi config tạm dùng cổng 3100 (cổng 3000 bị dev server của user chiếm).
- CI trên `8f1ddaa`: 1 unit fail (`trip-photos-dialog.test.tsx`, chạy đua trong harness có từ Wave D) → `66f8940` (dùng `useLayoutEffect`), chạy lại 3 lần đều 13/13. CI trên `66f8940`: integration `date-change` fail 4 test do Liveblocks chậm (test đầu chờ 26 s, ba test sau fail dây chuyền khi dọn dẹp); cùng file chạy ở máy 11/11. Production vẫn giữ bản cũ đến khi deployment mới được gán domain lúc 22:35.
- Kiểm production 22:35 (không đăng nhập): health `ok`; `/`, `/login`, `/discover` có bộ lọc: 200; `/api/v1/public-plans?people=4` → 400; `groupSize` có trên 12 plan (11 plan 1 người, 1 plan 3 người); `spend` đều `null` cho tới khi chủ plan publish lại. Lần đầu mở `/discover` 3,4 s (function nguội).

**Còn mở:**
- Kiểm tra độc lập V1; kiểm production khi đã đăng nhập (Edit/Save, "Add a new place…", Publish với "Show total cost" rồi lọc theo Budget); điện thoại thật.
- Chip có nền gần trùng nền trang ở cả hai chế độ (kiểu thiết kế có sẵn); "Go to your trips" trên nền `surface-raised` 2,4:1; viền avatar/nút trợ lý 1,6:1; chip People/Budget cuộn ngang ở 390 px.
- Test `date-change` phụ thuộc Liveblocks thật, hay fail trên CI khi mạng chậm.
