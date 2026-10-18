# TripShare — Debt Simplification

Tài liệu này định nghĩa thuật toán debt simplification cho TripShare v1.

Nguồn tham chiếu:
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`
- `docs/05-services.md`

Mục tiêu:
- tính net balance từ toàn bộ `Expense` / `ExpenseSplit` và `SettlementPayment`;
- giảm số giao dịch hoàn trả bằng greedy matching;
- đảm bảo tính đúng đắn của money/rounding;
- giữ thuật toán deterministic, dễ test và đủ nhanh cho nhóm nhỏ;
- không claim global optimum về số transaction.

---

# 1. Scope

TripShare hỗ trợ:

```text
EQUAL
PERCENTAGE
CUSTOM
```

Trước khi settlement chạy, mọi expense phải được normalize về:

```text
Expense
- paidBy
- amount

ExpenseSplit[]
- userId
- amount
```

Debt simplification không phụ thuộc trực tiếp vào `splitType`.

Settlement được tính live mỗi request:

```text
Expense + ExpenseSplit          SettlementPayment
        ↓                              ↓
Expense-only balances  ──greedy──▶  plan
        ↓                              ↓
net balances (+ payments)     replay payments (§3A)
                                       ↓
                                   transfers
```

`SettlementPayment` (FEAT-01) ghi nhận một giao dịch gợi ý đã được trả **đúng toàn bộ số tiền**. Kết quả settlement không được lưu; chỉ sự kiện "đã trả" được lưu và cộng vào balance (§2). Danh sách transfer là danh sách ổn định (§3A).

---

# 2. Net balance

Với mỗi Expense:

```text
balance[paidBy] += expense.amount
```

Với mỗi ExpenseSplit:

```text
balance[userId] -= split.amount
```

Với mỗi SettlementPayment `from → to` (FEAT-01 S3):

```text
balance[fromUserId] += payment.amount
balance[toUserId]   -= payment.amount
```

Payment không đổi tổng balance. Nếu Expense được thêm/sửa sau khi tick, balance còn lại có thể sinh transfer mới, kể cả chiều ngược lại (ví dụ B đã trả A 100 nhưng expense bị sửa còn 40 → A trả lại B 60); đó là kết quả kế toán đúng.

Ý nghĩa:

```text
balance > 0  → user cần nhận tiền
balance < 0  → user cần trả tiền
balance = 0  → đã cân bằng
```

Invariant bắt buộc:

```text
sum(all balances) == 0
```

---

# 3. Greedy debt simplification

TripShare v1 dùng chiến lược:

```text
largest debtor
↔
largest creditor
```

Mỗi vòng:

1. lấy creditor có balance dương lớn nhất;
2. lấy debtor có trị tuyệt đối balance âm lớn nhất;
3. tạo transfer:

```text
amount = min(
  creditor.balance,
  abs(debtor.balance)
)
```

4. cập nhật balance;
5. bỏ user khỏi tập xử lý khi balance về 0;
6. lặp đến khi không còn creditor/debtor.

Pseudo-code:

```text
balances = calculateNetBalances(expenses)

creditors = balances > 0
debtors   = balances < 0

while creditors not empty
  and debtors not empty:

    creditor = largest creditor
    debtor   = largest debtor

    amount = min(
        creditor.balance,
        abs(debtor.balance)
    )

    transfers.push(
        debtor -> creditor amount
    )

    creditor.balance -= amount
    debtor.balance += amount

    remove zero balances
```

Nếu nhiều creditor hoặc debtor có cùng trị tuyệt đối balance, chọn `userId` theo thứ tự tăng dần (`ASC`). Quy tắc này áp dụng độc lập cho cả hai phía để:

```text
same input
→ same output
```

---

# 3A. Danh sách transfer ổn định khi đánh dấu đã trả (D-FEAT01-S10)

## Vấn đề

Nếu chạy lại greedy từ đầu trên balance đã cộng payment sau mỗi lần tick, các dòng **khác** có thể đổi người nhận. Chạy thử trên 76.042 lần tick ngẫu nhiên, 3.436 lần (~4,5%) làm ít nhất một dòng không được tick đổi người nhận. Người dùng thấy giao dịch mình định trả biến thành giao dịch khác dù không ai sửa expense.

## Thuật toán

Hàm thuần `simplifyBalances(balances)` là vòng greedy của §3, không đổi (tie-break `userId ASC`), làm việc trên minor units (`bigint`).

```text
expenseBalances = net balances chỉ từ Expense/ExpenseSplit
plan            = simplifyBalances(expenseBalances)
running         = copy(expenseBalances)

for payment in payments ORDER BY createdAt ASC, id ASC:
    running[payment.from] += payment.amount
    running[payment.to]   -= payment.amount
    if plan có dòng (from, to, amount) khớp chính xác theo minor units:
        bỏ dòng khớp đầu tiên; các dòng còn lại giữ nguyên thứ tự
    else:
        // Expense đã đổi sau lần tick đó
        plan = simplifyBalances(running)

balances  = running
transfers = plan
```

Bất biến (sau mỗi bước, `plan` trả hết đúng `running`):

1. Khi Expense không đổi, tick một dòng chỉ làm **đúng dòng đó** biến mất; các dòng khác giữ nguyên người trả, người nhận, số tiền và thứ tự.
2. Danh sách luôn trả hết đúng `balances` trả về; tick hết thì danh sách rỗng và mọi balance bằng 0.
3. Chỉ khi Expense đổi (payment không còn khớp dòng nào lúc phát lại) thì danh sách mới có thể được tính lại toàn bộ.
4. Khi Expense không đổi, bỏ tick (xóa) một payment không phải mới nhất: phát lại các payment còn lại → danh sách gốc bỏ đi đúng các dòng của những payment còn lại, thứ tự giữ nguyên.

Bất biến 1–2 được kiểm chứng bằng property test có seed cố định trong `src/modules/expenses/domain/money-splits-settlement.test.ts`: 5.000 bộ balance ngẫu nhiên (3–8 người, một nửa lấy từ khoảng giá trị rất nhỏ để có nhiều balance bằng nhau), tick ngẫu nhiên từng dòng đang hiển thị cho tới khi hết; sau mỗi tick danh sách mới phải bằng danh sách cũ bỏ đúng dòng vừa tick và vẫn trả hết `balances`. Property test thứ hai đổi Expense sau vài lần tick và kiểm tra danh sách vẫn trả hết đúng `balances`. Thay phần phát lại bằng greedy chạy lại từ đầu làm test này fail.

## Ví dụ chạy tay

Balance ban đầu (chỉ từ Expense):

```text
A 8, B −8, C −9, D −2, E −7, F 18
```

Greedy (§3):

```text
1. C → F 9   (F 18 với C −9)
2. B → F 8   (F 9 với B −8)
3. E → A 7   (A 8 với E −7)
4. D → A 1   (A 1 và F 1 bằng nhau → A trước theo userId ASC)
5. D → F 1
```

D tick `D → F 1`. Balance sau payment: `A 8, B −8, C −9, D −1, E −7, F 17`.

Chạy lại greedy từ đầu trên balance mới:

```text
C → F 9, B → A 8, E → F 7, D → F 1
```

B và E bị đổi người nhận dù không ai sửa expense.

Phát lại (cách TripShare dùng): payment `D → F 1` khớp dòng 5 → chỉ bỏ dòng đó:

```text
C → F 9, B → F 8, E → A 7, D → A 1
```

Cả hai danh sách đều trả hết balance mới; chỉ cách phát lại giữ nguyên những gì người dùng đã thấy.

## Thứ tự phát lại và `clock_timestamp()`

Thứ tự phát lại `(createdAt ASC, id ASC)` là một phần của thuật toán. Trong PostgreSQL, `now()` trả về thời điểm transaction **bắt đầu**: một transaction bắt đầu sớm nhưng phải chờ khóa có thể commit sau mà vẫn mang `createdAt` sớm hơn transaction commit trước nó. Vì vậy `SettlementPayment.createdAt` mặc định `clock_timestamp()` (thời điểm chạy câu lệnh). INSERT chạy sau khi đã giữ khóa Trip `FOR UPDATE`, nên thứ tự `createdAt` trùng thứ tự commit. Service không tự gán `createdAt`. Integration test dựng đúng tình huống trên (transaction bắt đầu trước nhưng commit sau) và fail nếu default là `now()`.

Nếu hai payment trùng mili giây, tie-break bằng `id` có thể khác thứ tự commit nhưng không đổi kết quả: hai payment được validate tuần tự trên cùng danh sách nên cả hai đều khớp dòng gốc khi phát lại.

## Ghi payment

Tạo payment chỉ thành công khi `(fromUserId, toUserId, amount)` khớp chính xác một dòng của danh sách hiện tại (tính bằng đúng hàm hiển thị, trong transaction đã khóa Trip); nếu không → `409 SETTLEMENT_CHANGED`. Vì vậy mọi payment đều là một dòng đầy đủ của danh sách tại thời điểm tick.

---

# 4. Trade-off và complexity

Greedy được chọn vì:
- đơn giản;
- deterministic;
- dễ test;
- đủ nhanh cho nhóm phổ biến 3–8 người;
- giảm đáng kể số transaction trong thực tế.

Không guarantee số transaction tối thiểu tuyệt đối.

Complexity:

```text
m = số Expense
s = tổng ExpenseSplit
n = số user có non-zero balance
```

Tính balance:

```text
O(m + s)
```

Nếu scan list để lấy largest creditor/debtor mỗi vòng:

```text
O(n²)
```

Với scope hiện tại không cần heap/priority queue.

---

# 5. Money representation

Business money dùng `Decimal`, không dùng JavaScript `number`.

Mỗi Trip chỉ có một currency.

Không hỗ trợ:
- multi-currency trong cùng trip;
- exchange-rate conversion.

---

# 6. Currency precision

Precision theo currency, không dùng cố định 2 decimal places.

Ví dụ:

```text
VND → 0
JPY → 0
USD → 2
EUR → 2
```

Implementation cần một mapping/config:

```text
currency -> decimalPlaces
```

Mọi split/rounding phải normalize về precision của currency trước khi persist.

Ví dụ:

```text
VND 100000 / 3
→ 33334
→ 33333
→ 33333
```

```text
USD 100 / 3
→ 33.34
→ 33.33
→ 33.33
```

Invariant:

```text
sum(split.amount)
==
expense.amount
```

---

# 7. Split normalization

## EQUAL

Input:

```text
expense.amount
ordered userIds[]
```

Service:
1. chia đều theo currency precision;
2. tính remainder;
3. phân remainder theo đúng thứ tự `userIds/splits` client gửi lên.

Rule phải deterministic.

Ví dụ:

```text
100000 VND
[A, B, C]

A = 33334
B = 33333
C = 33333
```

---

## PERCENTAGE

Invariant:

```text
sum(percentage) == 100
```

Service tính amount theo percentage và currency precision.

Nếu rounding tạo remainder, remainder phải được phân deterministic sao cho:

```text
sum(split.amount)
==
expense.amount
```

---

## CUSTOM

Client gửi trực tiếp split amount.

Invariant:

```text
sum(split.amount)
==
expense.amount
```

Nếu không đúng:

```text
reject request
```

---

# 8. Membership / historical data rules

Tại thời điểm create/update Expense:

```text
paidBy
```

và mọi:

```text
ExpenseSplit.userId
```

phải là member hiện tại của Trip.

`paidBy` không bắt buộc nằm trong `ExpenseSplit`.

Khi user đã leave hoặc bị `DELETED`:
- `TripMember` có thể không còn;
- Expense/ExpenseSplit lịch sử vẫn tồn tại;
- user vẫn phải được tính trong settlement nếu còn balance.

Settlement dựa trên accounting history, không dựa chỉ trên active membership.

---

# 9. Settlement response

Response gồm:

```text
currency
balances[]      // Expense + SettlementPayment
transfers[]     // danh sách ổn định (§3A)
payments[]      // SettlementPayment, mới nhất trước (createdAt DESC, id DESC)
reduction       // { directCount, simplifiedCount } (§11)
```

Ví dụ:

```json
{
  "currency": "VND",
  "balances": [
    {
      "userId": "A",
      "balance": "200000"
    },
    {
      "userId": "B",
      "balance": "-80000"
    },
    {
      "userId": "C",
      "balance": "-120000"
    },
    {
      "userId": "D",
      "balance": "0"
    }
  ],
  "transfers": [
    {
      "fromUserId": "C",
      "toUserId": "A",
      "amount": "120000"
    },
    {
      "fromUserId": "B",
      "toUserId": "A",
      "amount": "80000"
    }
  ],
  "payments": [],
  "reduction": {
    "directCount": 4,
    "simplifiedCount": 2
  }
}
```

Rule:
- zero-balance user vẫn xuất hiện trong `balances`;
- không xuất hiện trong `transfers`;
- không tạo transfer amount = 0;
- không tạo transfer từ user tới chính mình.

---

# 10. Settlement service flow

```text
GET settlement
      ↓
assert requester is ACTIVE Trip member
      ↓
query Expense + ExpenseSplit + SettlementPayment
(một transaction RepeatableRead)
      ↓
Expense-only balances, validate sum == 0
      ↓
simplifyBalances() → plan
      ↓
replay payments (§3A) → balances + transfers
      ↓
reduction từ Expense-only (§11)
      ↓
return balances + transfers + payments + reduction
```

`settlementService`:
- tự query DB;
- chỉ read + calculate;
- không write DB.

Ghi payment nằm ở `settlementPaymentService` (tạo/xóa): khóa User `FOR SHARE` rồi Trip `FOR UPDATE` giống ghi Expense, và kiểm tra lại danh sách bằng cùng hàm tính toán.

---

# 11. Evaluation metrics

## Transaction reduction

Baseline transaction count:

Với mỗi ExpenseSplit:

```text
if split.userId != expense.paidBy
and split.amount > 0
→ 1 direct repayment obligation
```

Không tính self-payment:

```text
paidBy → paidBy
```

Metric:

```text
transactionReduction
=
baselineCount - simplifiedCount
```

```text
reductionRate
=
(transactionReduction / baselineCount) * 100
```

Nếu `baselineCount = 0`, reduction rate cần xử lý riêng để tránh divide-by-zero.

Settlement DTO trả `reduction` (FEAT-01 R1):

```text
reduction.directCount     = baselineCount (countBaselineObligations)
reduction.simplifiedCount = số transfer greedy sinh ra chỉ từ Expense, không tính payment
```

Hai số không đổi khi mọi người tick dần, nên dòng "Simplified from N direct debts to M transfers" không giảm theo payment. UI chỉ hiện dòng này khi `directCount > simplifiedCount`; không hiện phần trăm hay lịch sử.

---

## Runtime

Benchmark ghi tối thiểu:

```text
number of users
number of expenses
number of splits
runtime
```

Không hard-code performance target trước khi có benchmark thực tế.

---

# 12. Correctness invariants

Implementation phải giữ:

```text
1. sum(split.amount) == expense.amount
2. sum(all net balances) == 0
3. sau khi apply generated transfers:
   mọi final balance == 0
4. transfer.amount > 0
5. fromUserId != toUserId
6. same input -> same output
```

Nếu invariant 1 hoặc 2 sai, settlement phải fail thay vì trả kết quả sai.

---

# 13. Required test cases

## Split normalization

```text
EQUAL chia hết
EQUAL có remainder
PERCENTAGE tổng = 100
PERCENTAGE rounding
CUSTOM đúng tổng
CUSTOM sai tổng
paidBy không nằm trong splits
currency precision 0 decimals
currency precision 2 decimals
```

## Net balance

```text
single expense
multiple expenses
user vừa paidBy vừa nằm trong split
zero balance
left member
DELETED user
```

## Greedy settlement

```text
one creditor / many debtors
many creditors / one debtor
many-to-many
exact match
partial match
tie balances
deterministic output
```

## Invariant tests

```text
sum balances == 0
all balances settle to 0
no zero-value transfers
no self-transfers
```

## Settlement payments (FEAT-01)

```text
payment bằng đúng một transfer → chỉ transfer đó biến mất
payment vượt nợ sau khi expense đổi → transfer chiều ngược lại
expense thêm sau payment → kết quả đúng
VND/JPY (0 chữ số) và USD (2 chữ số)
reduction không đổi khi thêm payment
property test danh sách ổn định (§3A), seed cố định, ≥ 5.000 bộ, có tie
property test đổi expense sau khi tick
hồi quy ví dụ A–F (§3A)
undo payment không phải mới nhất
```

---

# 14. Out of scope v1

Không làm:

```text
global-optimum transaction search
multi-currency settlement
exchange-rate conversion
lưu kết quả settlement (chỉ lưu SettlementPayment)
trả một phần hoặc số tiền tự nhập (partial or custom-amount payment)
sửa payment, thông báo khi có người tick, audit log
payment integration
historical settlement snapshots
```

---

# 15. Decisions locked for v1

```text
Algorithm:
largest debtor ↔ largest creditor greedy

Money:
Decimal

Currency precision:
mapping theo currency
(VND/JPY = 0, USD/EUR = 2, ...)

Settlement:
live calculation

Persistence:
không lưu kết quả settlement;
SettlementPayment ghi nhận giao dịch đã trả đủ (FEAT-01)

Stable transfer list:
greedy trên Expense-only balances,
replay payments theo (createdAt ASC, id ASC);
createdAt default clock_timestamp()

EQUAL:
remainder theo input userIds/splits order

PERCENTAGE:
sum = 100%

CUSTOM:
sum split amount = Expense.amount

paidBy:
không bắt buộc nằm trong splits

Historical users:
left/DELETED user vẫn được tính

Zero balance:
vẫn trả trong balances

Tie-break:
userId ASC khi balance bằng nhau

Metrics:
transaction reduction + runtime

Goal:
significant simplification,
not guaranteed global optimum
```
