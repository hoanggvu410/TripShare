import { decimalToMinorUnits, minorUnitsToDecimalString } from "@/modules/expenses/domain/money";
import { AppError } from "@/shared/http/errors";

export interface AccountingExpense {
  paidBy: string;
  amount: string;
  splits: Array<{ userId: string; amount: string }>;
}

function invalidAccounting(): never {
  throw new AppError({
    code: "INVALID_ACCOUNTING_STATE",
    message: "Expense accounting is inconsistent.",
    status: 422,
  });
}

function compareUserIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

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

export function calculateSettlement(
  currency: string,
  currentMemberIds: string[],
  expenses: AccountingExpense[],
) {
  const balances = new Map<string, bigint>(currentMemberIds.map((id) => [id, 0n]));
  for (const expense of expenses) {
    const amount = decimalToMinorUnits(expense.amount, currency);
    balances.set(expense.paidBy, (balances.get(expense.paidBy) ?? 0n) + amount);
    let splitTotal = 0n;
    for (const split of expense.splits) {
      const value = decimalToMinorUnits(split.amount, currency, { allowZero: true });
      splitTotal += value;
      balances.set(split.userId, (balances.get(split.userId) ?? 0n) - value);
    }
    if (splitTotal !== amount) invalidAccounting();
  }
  if ([...balances.values()].reduce((sum, balance) => sum + balance, 0n) !== 0n) {
    invalidAccounting();
  }
  const mutable = new Map(balances);
  const transfers: Array<{ fromUserId: string; toUserId: string; amount: string }> = [];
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
    transfers.push({ fromUserId, toUserId, amount: minorUnitsToDecimalString(amount, currency) });
    mutable.set(toUserId, credit - amount);
    mutable.set(fromUserId, negativeDebt + amount);
  }
  return {
    currency,
    balances: [...balances]
      .sort((a, b) => compareUserIds(a[0], b[0]))
      .map(([userId, balance]) => ({
        userId,
        balance: minorUnitsToDecimalString(balance, currency),
      })),
    transfers,
  };
}
