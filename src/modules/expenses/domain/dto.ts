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
  /** Plan 41 L17: what was paid in another currency; `amount` is the converted value. */
  original: { amount: string; currency: string; rate: string } | null;
}

export interface SettlementPaymentDto {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: string;
  /** Paid in another currency: what was handed over. Null when paid in the trip currency. */
  original: { amount: string; currency: string } | null;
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

/** GET .../settlement/payee: what the viewer needs to pay one member they owe by VietQR. */
export interface TransferPayeeDto {
  /** The open transfer from the viewer to this member, whole VND. */
  amount: string;
  /** Null until the member saves a payee account in their profile. */
  bankAccount: { bankBin: string; accountNumber: string; accountName: string } | null;
}
