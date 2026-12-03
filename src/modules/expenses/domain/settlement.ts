import { decimalToMinorUnits, minorUnitsToDecimalString } from "@/modules/expenses/domain/money";
import { AppError } from "@/shared/http/errors";

export interface AccountingExpense {
  paidBy: string;
  amount: string;
  splits: Array<{ userId: string; amount: string }>;
}

/** Báo lỗi dữ liệu kế toán không nhất quán. */
function invalidAccounting(): never {
  throw new AppError({
    code: "INVALID_ACCOUNTING_STATE",
    message: "Expense accounting is inconsistent.",
    status: 422,
  });
}

/** So sánh hai id người dùng để sắp xếp ổn định. */
function compareUserIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Đếm số khoản nợ nếu không gộp. */
export function countBaselineObligations(expenses: AccountingExpense[]): number {
  return expenses.reduce(
    (count, expense) =>
      count +
      expense.splits.filter(
        (split) => split.userId !== expense.paidBy && !/^0(?:\.0+)?$/.test(split.amount),
      ).length,
    0,
  );
}

export interface AccountingPayment {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: string;
  createdAt: string;
}

export interface MinorUnitTransfer {
  fromUserId: string;
  toUserId: string;
  amount: bigint;
}

/**
 * Greedy debt simplification (docs/06): repeatedly settle the largest debtor against the largest
 * creditor, ties broken by userId ASC. Extracted unchanged from calculateSettlement (FEAT-01-B2).
 */
/** Thuật toán rút gọn công nợ (tham lam): ghép người nợ nhiều nhất với người được nhận nhiều nhất. */
export function simplifyBalances(balances: Map<string, bigint>): MinorUnitTransfer[] {
  const mutable = new Map(balances);
  const transfers: MinorUnitTransfer[] = [];
  while (true) {
    const creditors = [...mutable].filter(([, balance]) => balance > 0n);
    const debtors = [...mutable].filter(([, balance]) => balance < 0n);
    if (creditors.length === 0 && debtors.length === 0) break;
    if (!creditors.length || !debtors.length) invalidAccounting();
    creditors.sort((a, b) => (a[1] === b[1] ? compareUserIds(a[0], b[0]) : a[1] > b[1] ? -1 : 1));
    debtors.sort((a, b) => (a[1] === b[1] ? compareUserIds(a[0], b[0]) : a[1] < b[1] ? -1 : 1));
    const [toUserId, credit] = creditors[0];
    const [fromUserId, negativeDebt] = debtors[0];
    if (toUserId === fromUserId) invalidAccounting();
    const amount = credit < -negativeDebt ? credit : -negativeDebt;
    if (amount <= 0n) invalidAccounting();
    transfers.push({ fromUserId, toUserId, amount });
    mutable.set(toUserId, credit - amount);
    mutable.set(fromUserId, negativeDebt + amount);
  }
  return transfers;
}

/** Sắp xếp các lần thanh toán theo thời gian. */
function comparePayments(left: AccountingPayment, right: AccountingPayment): number {
  const byTime = Date.parse(left.createdAt) - Date.parse(right.createdAt);
  return byTime !== 0 ? byTime : compareUserIds(left.id, right.id);
}

/**
 * Live settlement. `balances` = Expense balances plus every SettlementPayment
 * (`from += amount`, `to -= amount`). `transfers` is the stable list (D-FEAT01-S10, plan 24
 * §1.3): greedy on Expense-only balances, then payments replayed by (createdAt ASC, id ASC). A
 * payment equal to a listed transfer removes the first such line and keeps the order of the rest;
 * any other payment (Expenses changed since that tick) re-simplifies the running balances.
 */
/** Tính số dư ròng (net balance) của từng người và các lần chuyển tiền để quyết toán. */
export function calculateSettlement(
  currency: string,
  currentMemberIds: string[],
  expenses: AccountingExpense[],
  payments: AccountingPayment[] = [],
) {
  const expenseBalances = new Map<string, bigint>(currentMemberIds.map((id) => [id, 0n]));
  for (const expense of expenses) {
    const amount = decimalToMinorUnits(expense.amount, currency);
    expenseBalances.set(expense.paidBy, (expenseBalances.get(expense.paidBy) ?? 0n) + amount);
    let splitTotal = 0n;
    for (const split of expense.splits) {
      const value = decimalToMinorUnits(split.amount, currency, { allowZero: true });
      splitTotal += value;
      expenseBalances.set(split.userId, (expenseBalances.get(split.userId) ?? 0n) - value);
    }
    if (splitTotal !== amount) invalidAccounting();
  }
  if ([...expenseBalances.values()].reduce((sum, balance) => sum + balance, 0n) !== 0n) {
    invalidAccounting();
  }
  const balances = new Map(expenseBalances);
  let plan = simplifyBalances(expenseBalances);
  for (const payment of [...payments].sort(comparePayments)) {
    const amount = decimalToMinorUnits(payment.amount, currency);
    balances.set(payment.fromUserId, (balances.get(payment.fromUserId) ?? 0n) + amount);
    balances.set(payment.toUserId, (balances.get(payment.toUserId) ?? 0n) - amount);
    const index = plan.findIndex(
      (transfer) =>
        transfer.fromUserId === payment.fromUserId &&
        transfer.toUserId === payment.toUserId &&
        transfer.amount === amount,
    );
    plan =
      index >= 0 ? plan.filter((_, position) => position !== index) : simplifyBalances(balances);
  }
  return {
    currency,
    balances: [...balances]
      .sort((a, b) => compareUserIds(a[0], b[0]))
      .map(([userId, balance]) => ({
        userId,
        balance: minorUnitsToDecimalString(balance, currency),
      })),
    transfers: plan.map((transfer) => ({
      fromUserId: transfer.fromUserId,
      toUserId: transfer.toUserId,
      amount: minorUnitsToDecimalString(transfer.amount, currency),
    })),
  };
}
