# TripShare — Debt Simplification

Tài liệu này định nghĩa thuật toán debt simplification cho TripShare v1.

Nguồn tham chiếu:
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`
- `docs/05-services.md`

Mục tiêu:
- tính net balance từ toàn bộ `Expense` / `ExpenseSplit`;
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
Expense + ExpenseSplit
        ↓
net balances
        ↓
greedy simplification
        ↓
transfers
```

Không có `SettlementRecord` trong v1.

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
balances[]
transfers[]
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
  ]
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
assert requester is Trip member
      ↓
query Expense + ExpenseSplit
      ↓
calculateNetBalances()
      ↓
validate sum balances == 0
      ↓
simplifyDebts()
      ↓
return balances + transfers
```

`settlementService`:
- tự query DB;
- chỉ read + calculate;
- không write DB.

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

---

# 14. Out of scope v1

Không làm:

```text
global-optimum transaction search
multi-currency settlement
exchange-rate conversion
SettlementRecord persistence
partial settlement tracking
mark-as-paid transfer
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
no SettlementRecord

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
