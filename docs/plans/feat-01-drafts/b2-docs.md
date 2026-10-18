# FEAT-01-B2 — Draft text for shared docs (docs/01, docs/03, docs/05)

Per the FEAT-01 shared-docs rule, B2 does not edit `docs/01-overview-final.md`, `docs/03-api-routes.md` or `docs/05-services.md`. The Orchestrator merges the blocks below in O2 and then deletes this draft folder. Each block names the insertion point and the action (replace / insert after). Text inside each fence goes in verbatim.

Source of truth: plan 23 S1–S10, R1; plan 24 §1; implementation on branch `agent/feat-01/b2-settlement-payment`.

---

## 1. `docs/01-overview-final.md`

### 1.1 §5 "v1 Core" → **Expense Tracking**: insert after the bullet beginning `- **Tối giản hóa giao dịch hoàn trả**`

````markdown
- **Settle-up checklist**: mọi thành viên xem danh sách giao dịch gợi ý; chỉ người trả hoặc người nhận của một giao dịch được đánh dấu "đã trả" (đúng toàn bộ số tiền) và bỏ đánh dấu. Khoản đã trả được cộng vào balance; khi expense không đổi, đánh dấu một dòng chỉ làm dòng đó biến mất khỏi danh sách. Settlement hiện thêm một dòng "N khoản nợ trực tiếp → M giao dịch". Không hỗ trợ trả một phần hoặc số tiền tự nhập.
````

---

## 2. `docs/03-api-routes.md`

### 2.1 §2.2 Expense Tracking permission table: insert two rows after `| Sửa/xóa expense của người khác |    ❌ |     ❌ |`

````markdown
| Tick/bỏ tick giao dịch mình là payer/payee |    ✅ |     ✅ |
| Tick/bỏ tick giao dịch của người khác       |    ❌ |     ❌ |
````

Then insert after the paragraph `Quyền sửa/xóa dựa trên \`Expense.createdBy\`, ...`:

````markdown
Tick/bỏ tick settlement payment chỉ dành cho `fromUserId` hoặc `toUserId` của giao dịch, là member hiện tại và `ACTIVE`; OWNER không override.
````

### 2.2 `## PATCH /api/v1/trips/:tripId`: insert after the line `Nếu gửi \`destination\`, giá trị sau trim phải non-empty. Date và currency validation dùng cùng invariant như create.`

````markdown
Đổi `currency` bị chặn khi Trip đã có `Expense` **hoặc** `SettlementPayment` → `409 TRIP_CURRENCY_LOCKED` (FEAT-01 S7).
````

### 2.3 §10 "Settlement / debt simplification": replace everything from the heading `# 10. Settlement / debt simplification` up to (not including) the `---` before `# 11. Community — Publish, Explore, Clone` with:

````markdown
# 10. Settlement / debt simplification

Settlement được tính **live** từ `Expense` + `ExpenseSplit` + `SettlementPayment` hiện tại; kết quả settlement không được lưu. `SettlementPayment` (FEAT-01) chỉ ghi nhận "A đã trả B đúng toàn bộ số tiền của một giao dịch gợi ý". Thuật toán và danh sách ổn định: `docs/06-debt-simplification-revised.md` §2, §3A.

## `GET /api/v1/trips/:tripId/settlement`

Tính net balance, tập giao dịch hoàn trả còn lại, danh sách payment đã ghi nhận và số liệu reduction.

**Permission:** member của trip, User `ACTIVE`.

Không phụ thuộc `planMode`.

**Response `200`:**

```json
{
  "currency": "VND",
  "balances": [
    { "userId": "user_a", "balance": "200000" },
    { "userId": "user_b", "balance": "0" },
    { "userId": "user_c", "balance": "-120000" }
  ],
  "transfers": [
    { "fromUserId": "user_c", "toUserId": "user_a", "amount": "120000" }
  ],
  "payments": [
    {
      "id": "cm1payment",
      "fromUserId": "user_b",
      "toUserId": "user_a",
      "amount": "80000",
      "createdBy": "user_b",
      "createdAt": "2026-10-19T08:30:00.000Z"
    }
  ],
  "reduction": { "directCount": 4, "simplifiedCount": 2 }
}
```

- `balances`: balance từ Expense **cộng** payment (`from += amount`, `to -= amount`). `balance > 0`: user cần nhận tiền; `balance < 0`: user cần trả tiền.
- `transfers`: danh sách ổn định. Greedy chạy trên balance chỉ từ Expense, rồi payment được phát lại theo `(createdAt ASC, id ASC)`: payment khớp chính xác một dòng thì chỉ bỏ dòng đó, không khớp (expense đã đổi sau lần tick) thì tính lại từ balance tại thời điểm đó. Khi expense không đổi, tick một dòng chỉ làm dòng đó biến mất, các dòng khác giữ nguyên thứ tự.
- `payments`: mọi `SettlementPayment` của trip, mới nhất trước (`createdAt DESC, id DESC`). `amount` theo precision của `Trip.currency`. Có thể chứa user đã rời trip hoặc `DELETED`/`BANNED`.
- `reduction.directCount`: số khoản nợ trực tiếp (mỗi split khác người trả với amount > 0). `reduction.simplifiedCount`: số giao dịch greedy sinh ra **chỉ từ Expense**, không tính payment, nên không đổi khi mọi người tick dần.

Kết quả được tính lại ở mỗi request nên tự phản ánh expense/payment vừa thay đổi. API không khẳng định đây là số transaction tối ưu tuyệt đối.

## `POST /api/v1/trips/:tripId/settlement/payments`

Đánh dấu một giao dịch gợi ý là đã trả (tick).

**Permission:** User `ACTIVE`, member hiện tại của trip, và là `fromUserId` hoặc `toUserId` của giao dịch. Không phụ thuộc `planMode`. Mutation phải qua same-origin check.

**Request:**

```json
{
  "fromUserId": "user_b",
  "toUserId": "user_a",
  "amount": "80000"
}
```

- strict object; `fromUserId`, `toUserId` non-empty và khác nhau; `amount` là decimal text (`^(0|[1-9]\d*)(\.\d+)?$`). Sai format → `400 VALIDATION_ERROR`.
- Server khóa User `FOR SHARE` rồi Trip `FOR UPDATE`, tính lại danh sách transfer hiện tại bằng đúng hàm của `GET`, và chỉ ghi khi `(fromUserId, toUserId, amount)` khớp chính xác một dòng (so theo minor units của `Trip.currency`). Không có trả một phần hay số tiền tự nhập.
- `createdBy` = user hiện tại; `createdAt` do database gán (`clock_timestamp()`).

**Response `201`:**

```json
{
  "id": "cm1payment",
  "fromUserId": "user_b",
  "toUserId": "user_a",
  "amount": "80000",
  "createdBy": "user_b",
  "createdAt": "2026-10-19T08:30:00.000Z"
}
```

**Errors:**

| Code | HTTP | Khi nào |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | body sai format, `fromUserId == toUserId`, field thừa |
| `INVALID_ORIGIN` | 403 | origin không hợp lệ |
| `AUTH_REQUIRED` | 401 | không có session |
| `ACCOUNT_DISABLED` | 403 | User không còn `ACTIVE` |
| `TRIP_NOT_FOUND` | 404 | Trip không tồn tại |
| `FORBIDDEN` | 403 | không phải member hiện tại, hoặc không phải payer/payee của giao dịch |
| `SETTLEMENT_CHANGED` | 409 | không khớp giao dịch gợi ý hiện tại (expense hoặc payment vừa đổi, tick trùng đồng thời, amount không biểu diễn được theo currency); client tải lại settlement |
| `UNSUPPORTED_EXPENSE_CURRENCY` | 422 | currency của Trip không được Expense Tracking hỗ trợ |

## `DELETE /api/v1/trips/:tripId/settlement/payments/:paymentId`

Bỏ tick: xóa vật lý một payment. Không có route sửa payment.

**Permission:** User `ACTIVE`, member hiện tại của trip, và là `fromUserId` hoặc `toUserId` của payment. Không phụ thuộc `planMode`. Mutation phải qua same-origin check. Cùng thứ tự khóa với `POST`.

**Response:** `204 No Content`.

**Errors:** `AUTH_REQUIRED` (401), `ACCOUNT_DISABLED` (403), `TRIP_NOT_FOUND` (404), `FORBIDDEN` (403, không phải member hiện tại hoặc không phải payer/payee), `SETTLEMENT_PAYMENT_NOT_FOUND` (404, payment không tồn tại hoặc thuộc Trip khác). Membership được kiểm tra trước nên non-member luôn nhận `403`.
````

### 2.4 Route summary table, section "## Expense Tracking": insert after the row `| GET    | \`/api/v1/trips/:tripId/settlement\`          | Trip member     |`

````markdown
| POST   | `/api/v1/trips/:tripId/settlement/payments`            | Trip member; payer or payee of the transfer |
| DELETE | `/api/v1/trips/:tripId/settlement/payments/:paymentId` | Trip member; payer or payee of the payment  |
````

(Prettier will realign the table columns.)

### 2.5 Invariants list near the end: replace item 14

Replace:

````markdown
14. Settlement luôn tính live, không persist.
````

with:

````markdown
14. Settlement luôn tính live; chỉ `SettlementPayment` (giao dịch đã trả đủ) được lưu. Chỉ payer/payee (member hiện tại, `ACTIVE`) được tạo/xóa payment; payment không được publish hoặc clone.
````

And in item 22, replace `Publish phải loại Expense, ExpenseSplit, TripMember, private Comment và private auth/realtime state.` with:

````markdown
22. Publish phải loại Expense, ExpenseSplit, SettlementPayment, TripMember, private Comment và private auth/realtime state.
````

---

## 3. `docs/05-services.md`

### 3.1 §7 Service catalog code block: insert `settlementPaymentService` on a new line after `settlementService`

````text
settlementPaymentService
````

### 3.2 §7 "Vị trí trong code (REF-01)" table: replace the `expenses` row

Replace:

````markdown
| `expenses` | `expense-service`, `settlement-service` |
````

with:

````markdown
| `expenses` | `expense-service`, `expense-locks`, `settlement-service`, `settlement-payment-service` |
````

### 3.3 §9 tripService → `## updateTrip()`: insert after the bullet list of editable fields (after `- currency.`)

````markdown
Đổi `currency` bị chặn (`409 TRIP_CURRENCY_LOCKED`) khi Trip đã có `Expense` hoặc `SettlementPayment`; guard `assertTripCurrencyChangeAllowed` khóa Trip `FOR UPDATE` rồi đếm cả hai bảng (trips gọi Prisma trực tiếp, không import module expenses).
````

### 3.4 §17 settlementService: replace the whole section from `# 17. settlementService` up to (not including) the `---` before `# 18. routeOptimizationService` with:

````markdown
# 17. settlementService

## Responsibility

Settlement service:

```text
read
calculate
return
```

Không write database.

## Functions

```ts
getSettlement(userId, tripId)                       // public API của module
readTripSettlement(transaction, tripId, currency)  // nội bộ module, dùng chung với settlementPaymentService
```

Domain thuần (`src/modules/expenses/domain/settlement.ts`):

```ts
simplifyBalances(balances)                                   // greedy §3 docs/06, không đổi
calculateSettlement(currency, memberIds, expenses, payments) // balances + danh sách ổn định
countBaselineObligations(expenses)                           // reduction.directCount
```

## Flow

```text
assert ACTIVE user, Trip tồn tại, member hiện tại
        ↓
một transaction RepeatableRead:
query TripMember + Expense/ExpenseSplit + SettlementPayment
        ↓
Expense-only balances (validate split và tổng = 0)
        ↓
simplifyBalances() → plan
        ↓
phát lại payment theo (createdAt ASC, id ASC):
  khớp dòng → bỏ dòng đó; không khớp → simplifyBalances(running)
        ↓
balances (Expense + payment), transfers, payments (mới nhất trước),
reduction { directCount, simplifiedCount (chỉ từ Expense) }
```

Route chỉ gọi:

```ts
getSettlement(user.id, tripId)
```

## Persistence

Không lưu kết quả settlement. Mỗi request tính lại từ current data, nên create/update/delete Expense và tạo/xóa SettlementPayment tự phản ánh vào lần đọc tiếp theo. Danh sách ổn định và lý do dùng `clock_timestamp()`: `docs/06-debt-simplification-revised.md` §3A.

---

# 17.1 settlementPaymentService

## Responsibility

Tạo và xóa `SettlementPayment` (tick / bỏ tick một giao dịch gợi ý). Không có sửa payment.

## Functions

```ts
createSettlementPayment(actorId, tripId, input) // 201, SettlementPaymentDto
deleteSettlementPayment(actorId, tripId, paymentId) // 204
```

## createSettlementPayment()

Trong một `prisma.$transaction`:

1. `lockActiveActor` — User `FOR SHARE` (`AUTH_REQUIRED` / `ACCOUNT_DISABLED`);
2. `lockTrip` — Trip `FOR UPDATE`, lấy currency (`TRIP_NOT_FOUND`);
3. actor là member hiện tại (`403 FORBIDDEN`);
4. actor là `fromUserId` hoặc `toUserId` (`403 FORBIDDEN`, "Only the payer or the receiver can mark this transfer.");
5. `readTripSettlement` (cùng hàm với `getSettlement`); `(from, to, amount)` phải khớp chính xác một transfer theo minor units, nếu không → `409 SETTLEMENT_CHANGED`;
6. insert với `createdBy = actorId`; `createdAt` do database gán (`clock_timestamp()`), service không tự gán.

Thứ tự khóa User → Trip giống `createExpense`/`updateExpense`/`deleteExpense` (hai hàm khóa nằm trong `expense-locks.ts`), nên tick, ghi Expense và đổi currency được tuần tự hóa trên hàng Trip và không deadlock. Hai tick đồng thời cùng một giao dịch: một `201`, một `409`.

## deleteSettlementPayment()

Cùng thứ tự khóa; actor là member hiện tại (`403`); `findFirst({ id: paymentId, tripId })` không có → `404 SETTLEMENT_PAYMENT_NOT_FOUND`; actor không phải payer/payee → `403 FORBIDDEN`; xóa vật lý.

## Historical data

Payment của member đã rời trip hoặc user `DELETED`/`BANNED` được giữ (FK `Restrict`); bên còn lại của giao dịch vẫn tick/bỏ tick được nếu là member hiện tại và `ACTIVE`. Xóa Trip cascade payment. Publish và clone không đọc bảng này.
````
