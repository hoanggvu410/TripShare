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

export interface SettlementPaymentDto {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: string;
  createdBy: string;
  createdAt: string;
}

export interface SettlementDto {
  currency: string;
  balances: Array<{ userId: string; balance: string }>;
  transfers: Array<{ fromUserId: string; toUserId: string; amount: string }>;
  /** Newest first: (createdAt DESC, id DESC). */
  payments: SettlementPaymentDto[];
  /** directCount: baseline obligations; simplifiedCount: transfers from Expenses only (R1). */
  reduction: { directCount: number; simplifiedCount: number };
}
