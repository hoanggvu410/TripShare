export interface ExpenseDto {
  id: string;
  tripId: string;
  paidBy: string;
  createdBy: string;
  amount: string;
  description: string;
  category: string | null;
  splitType: "EQUAL" | "PERCENTAGE" | "CUSTOM";
  expenseDate: string;
  createdAt: string;
  splits: Array<{ userId: string; amount: string; percentage: number | null }>;
}

export interface SettlementDto {
  currency: string;
  balances: Array<{ userId: string; balance: string }>;
  transfers: Array<{ fromUserId: string; toUserId: string; amount: string }>;
}
