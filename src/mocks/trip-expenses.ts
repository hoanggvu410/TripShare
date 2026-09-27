export type ExpenseCategory = "lodging" | "transit" | "food" | "tickets";

export type ExpenseBalanceTone = "positive" | "negative" | "neutral";

export interface ExpenseRecordMock {
  id: string;
  title: string;
  category: ExpenseCategory;
  date: string;
  paidByUserId: string;
  createdByUserId: string;
  amount: string;
  splitSummary: string;
  balanceLabel: string;
  balanceTone: ExpenseBalanceTone;
}

export interface ExpenseMemberMock {
  id: string;
  name: string;
  avatarTone: "primary" | "yellow" | "coral" | "neutral";
  paidTotal: string;
  balance: string;
  balanceTone: ExpenseBalanceTone;
}

export interface SuggestedTransferMock {
  id: string;
  fromUserId: string;
  toUserId: string;
  amount: string;
  note: string;
}

export interface ExpenseCategorySummaryMock {
  category: ExpenseCategory;
  percentage: number;
}

export interface TripExpensesMock {
  tripId: string;
  currency: "VND";
  currentUserId: string;
  totalSpent: string;
  currentUserBalance: string;
  expenses: ExpenseRecordMock[];
  members: ExpenseMemberMock[];
  suggestedTransfers: SuggestedTransferMock[];
  categorySummary: ExpenseCategorySummaryMock[];
}

export const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  lodging: "Lodging",
  transit: "Transit",
  food: "Food & Dining",
  tickets: "Tickets",
};

export const tripExpensesMock: TripExpensesMock = {
  tripId: "japan-spring-2027",
  currency: "VND",
  currentUserId: "hoang",
  totalSpent: "18,450,000",
  currentUserBalance: "+1,250,000",
  expenses: [
    {
      id: "expense-kyoto-hotel",
      title: "Kyoto Hotel",
      category: "lodging",
      date: "Mar 12, 2027",
      paidByUserId: "hoang",
      createdByUserId: "hoang",
      amount: "7,200,000",
      splitSummary: "Split equally (5)",
      balanceLabel: "You lent 5,760,000 VND",
      balanceTone: "positive",
    },
    {
      id: "expense-shinkansen",
      title: "Shinkansen Tickets",
      category: "transit",
      date: "Mar 11, 2027",
      paidByUserId: "minh",
      createdByUserId: "minh",
      amount: "5,600,000",
      splitSummary: "Split equally (5)",
      balanceLabel: "You owe 1,120,000 VND",
      balanceTone: "negative",
    },
    {
      id: "expense-gion-dinner",
      title: "Dinner in Gion",
      category: "food",
      date: "Mar 12, 2027",
      paidByUserId: "lan",
      createdByUserId: "lan",
      amount: "3,200,000",
      splitSummary: "Split equally (5)",
      balanceLabel: "You owe 640,000 VND",
      balanceTone: "negative",
    },
    {
      id: "expense-local-transport",
      title: "Local Transport",
      category: "transit",
      date: "Mar 10, 2027",
      paidByUserId: "hoang",
      createdByUserId: "hoang",
      amount: "1,450,000",
      splitSummary: "Split equally (5)",
      balanceLabel: "You lent 1,160,000 VND",
      balanceTone: "positive",
    },
    {
      id: "expense-skytree",
      title: "Tokyo Skytree Entry",
      category: "tickets",
      date: "Mar 10, 2027",
      paidByUserId: "hoang",
      createdByUserId: "duc",
      amount: "1,000,000",
      splitSummary: "Split equally (5)",
      balanceLabel: "You lent 800,000 VND",
      balanceTone: "positive",
    },
  ],
  members: [
    {
      id: "hoang",
      name: "Hoang Nguyen",
      avatarTone: "primary",
      paidTotal: "9,650,000",
      balance: "+1,250,000",
      balanceTone: "positive",
    },
    {
      id: "minh",
      name: "Minh Tran",
      avatarTone: "yellow",
      paidTotal: "5,600,000",
      balance: "-470,000",
      balanceTone: "negative",
    },
    {
      id: "lan",
      name: "Lan Pham",
      avatarTone: "coral",
      paidTotal: "3,200,000",
      balance: "-420,000",
      balanceTone: "negative",
    },
    {
      id: "duc",
      name: "Duc Le",
      avatarTone: "neutral",
      paidTotal: "0",
      balance: "-360,000",
      balanceTone: "negative",
    },
    {
      id: "mai",
      name: "Mai Nguyen",
      avatarTone: "primary",
      paidTotal: "0",
      balance: "0",
      balanceTone: "neutral",
    },
  ],
  suggestedTransfers: [
    {
      id: "transfer-minh-hoang",
      fromUserId: "minh",
      toUserId: "hoang",
      amount: "470,000",
      note: "Suggested repayment",
    },
    {
      id: "transfer-lan-hoang",
      fromUserId: "lan",
      toUserId: "hoang",
      amount: "420,000",
      note: "Suggested repayment",
    },
    {
      id: "transfer-duc-hoang",
      fromUserId: "duc",
      toUserId: "hoang",
      amount: "360,000",
      note: "Suggested repayment",
    },
  ],
  categorySummary: [
    { category: "lodging", percentage: 39 },
    { category: "transit", percentage: 38 },
    { category: "food", percentage: 17 },
    { category: "tickets", percentage: 6 },
  ],
};
