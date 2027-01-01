import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD' | 'JPY';

export type TransactionType = 'expense' | 'income' | 'settlement';

export type BuiltInExpenseCategory =
  | 'Housing'
  | 'Groceries'
  | 'Dining'
  | 'Transport'
  | 'Utilities'
  | 'Entertainment'
  | 'Travel'
  | 'Health'
  | 'Shopping'
  | 'Subscriptions'
  | 'Other';

export type ExpenseCategory = BuiltInExpenseCategory | (string & {});

export type BuiltInIncomeCategory = 'Salary' | 'Freelance' | 'Investment' | 'Refund' | 'Other';

export type IncomeCategory = BuiltInIncomeCategory | (string & {});

export type TransactionCategory = ExpenseCategory | IncomeCategory | 'Settlement';

export type CustomCategoryKind = 'expense' | 'income';

export interface CustomCategoryRecord {
  id: string;
  ownerId: string;
  name: string;
  kind: CustomCategoryKind;
  hidden?: boolean;
  isBuiltInVirtual?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SplitMethod = 'none' | 'equal' | 'exact' | 'percentage';

export type GroupCategory = 'Trip' | 'Home' | 'Couple' | 'Dining' | 'Event' | 'Other';

export type SettlementDirection = 'none' | 'paid_to_them' | 'received_from_them';

export type PaymentMode = 'none' | 'cash' | 'upi' | 'credit_card';

export interface CreditCardRecord {
  id: string;
  ownerId: string;
  name: string;
  statementDay?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CreditCardPaymentRecord {
  id: string;
  ownerId: string;
  cardId: string;
  cardName: string;
  cycleKey: string; // YYYY-MM (the statement closing month)
  amount: number;
  paidDate: string; // YYYY-MM-DD
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CreditCardStatementStatus = 'no_due' | 'unpaid' | 'partial' | 'paid' | 'advance';

export interface CreditCardCycleSummary {
  cycleKey: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
  openingBalance: number; // > 0 unpaid carried in, < 0 advance credit carried in
  purchases: TransactionRecord[];
  purchasesTotal: number;
  statementDue: number; // openingBalance + purchasesTotal
  payments: CreditCardPaymentRecord[];
  paymentsTotal: number;
  closingBalance: number; // statementDue - paymentsTotal
  remainingBalance: number; // max(0, closingBalance)
  advanceBalance: number; // max(0, -closingBalance)
  status: CreditCardStatementStatus;
}

export interface SplitEntry {
  memberId: string;
  memberName: string;
  memberEmail?: string;
  amount: number;
  isSelf: boolean;
}

export interface SharedSplitEntry {
  memberId: string;
  memberName: string;
  memberEmail: string;
  amount: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserSettings {
  ownerId: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
  updatedAt?: Timestamp;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: TransactionType;
  title: string;
  amount: number;
  personalShare: number;
  category: TransactionCategory;
  date: string; // YYYY-MM-DD
  notes: string;
  isShared: boolean;
  groupId: string;
  groupName: string;
  paidByMemberId: string;
  paidByMemberName: string;
  paidByMemberEmail?: string;
  splitMethod: SplitMethod;
  splits: SplitEntry[];
  settlementCounterpartyId: string;
  settlementCounterpartyName: string;
  settlementCounterpartyEmail?: string;
  settlementDirection: SettlementDirection;
  paymentMode?: PaymentMode;
  creditCardId?: string;
  creditCardName?: string;
  isCollaborative?: boolean;
  isJointSynced?: boolean;
  jointAccountId?: string;
  sourceJointEntryId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SharedExpenseRecord {
  id: string;
  groupId: string;
  groupName: string;
  createdByUid: string;
  createdByEmail: string;
  type: 'expense' | 'settlement';
  title: string;
  amount: number;
  category: TransactionCategory;
  date: string;
  notes: string;
  paidByMemberId: string;
  paidByMemberName: string;
  paidByMemberEmail: string;
  splitMethod: SplitMethod;
  splits: SharedSplitEntry[];
  settlementToMemberId: string;
  settlementToMemberName: string;
  settlementToMemberEmail: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BudgetRecord {
  id: string;
  ownerId: string;
  category: ExpenseCategory;
  monthlyLimit: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GroupRecord {
  id: string;
  ownerId: string;
  createdByUid?: string;
  name: string;
  category: GroupCategory;
  description: string;
  defaultSplit: 'equal' | 'exact' | 'percentage';
  simplifyDebts: boolean;
  memberEmails?: string[];
  isCollaborative?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GroupMemberRecord {
  id: string;
  ownerId: string;
  groupId: string;
  name: string;
  email: string;
  isSelf: boolean;
  uid?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FriendRecord {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppView =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'cards'
  | 'rds'
  | 'categories'
  | 'recurring'
  | 'groups'
  | 'joint'
  | 'friends';

export type DepositType = 'rd' | 'fd' | 'sip' | 'stock';

export type RdCompounding = 'quarterly' | 'monthly' | 'half_yearly' | 'yearly';

export interface RecurringDepositRecord {
  id: string;
  ownerId: string;
  depositType?: DepositType; // Defaults to 'rd' for backwards compatibility
  name: string;
  category: string; // Optional linked category path (e.g. "Savings:Rd home repairing", "Savings:SIP Nifty 50")
  monthlyAmount: number; // Monthly installment for RD/SIP, principal for FD, or total invested for share market
  interestRate: number; // Annual % p.a. (expected return % for SIP/share market)
  compounding: RdCompounding;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (maturity / target date)
  currentValue?: number; // Optional actual current market value (for share market & live-tracked SIPs)
  marketSymbol?: string; // AMFI scheme code (SIP) or ticker symbol (Share Market, e.g. TCS.NS)
  units?: number; // Number of shares or mutual fund units held
  lastMarketPrice?: number; // Latest fetched share price or NAV per unit
  lastPriceUpdatedAt?: string; // Date/timestamp of latest fetched price (e.g. YYYY-MM-DD)
  priceCurrency?: string; // Quote currency code (e.g. INR, USD)
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

export type RecurringTargetType = 'personal' | 'joint';

export interface RecurringRuleRecord {
  id: string;
  ownerId: string;
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | IncomeCategory;
  frequency: RecurringFrequency;
  billingDay: number;
  startDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  lastPostedDate: string; // '' or YYYY-MM-DD
  enabled: boolean;
  targetType: RecurringTargetType;
  targetAccountId: string;
  targetAccountName: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface QuickPresetRecord {
  id: string;
  ownerId: string;
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | IncomeCategory;
  targetType: RecurringTargetType;
  targetAccountId: string;
  targetAccountName: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type JointAccountEntryType = 'deposit' | 'expense' | 'withdrawal';

export type JointEntryCategory = ExpenseCategory | IncomeCategory | 'Transfer' | 'Reimbursement';

export interface JointAccountRecord {
  id: string;
  createdByUid: string;
  name: string;
  institution: string;
  description: string;
  openingBalance: number;
  memberEmails: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface JointAccountMemberRecord {
  id: string;
  accountId: string;
  name: string;
  email: string;
  uid: string;
  isSelf?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface JointAccountEntryRecord {
  id: string;
  accountId: string;
  accountName: string;
  createdByUid: string;
  createdByEmail: string;
  type: JointAccountEntryType;
  title: string;
  amount: number;
  category: JointEntryCategory;
  date: string; // YYYY-MM-DD
  notes: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface JointAccountMemberSummary {
  key: string;
  name: string;
  email: string;
  isSelf: boolean;
  depositsTotal: number;
  depositsMonth: number;
  spentTotal: number;
  spentMonth: number;
  extraPaidTotal: number;
  extraPaidMonth: number;
  reimbursedTotal: number;
  owedBalance: number;
  withdrawalsTotal: number;
  withdrawalsMonth: number;
  contributionSharePct: number;
  contributionShareMonthPct: number;
}

export interface JointAccountSummary {
  openingBalance: number;
  totalDeposits: number;
  totalExpenses: number;
  poolExpensesTotal: number;
  extraExpensesTotal: number;
  totalWithdrawals: number;
  totalReimbursed: number;
  totalOwedToMembers: number;
  currentBalance: number;
  monthDeposits: number;
  monthExpenses: number;
  poolExpensesMonth: number;
  extraExpensesMonth: number;
  monthWithdrawals: number;
  monthReimbursed: number;
  monthNet: number;
  memberSummaries: JointAccountMemberSummary[];
  categoryBreakdown: Array<{ category: ExpenseCategory; amount: number; sharePct: number }>;
}

export interface SimplifiedTransfer {
  fromId: string;
  fromName: string;
  fromIsSelf: boolean;
  toId: string;
  toName: string;
  toIsSelf: boolean;
  amount: number;
}

export interface GroupMemberBalance {
  memberId: string;
  name: string;
  email: string;
  isSelf: boolean;
  totalPaid: number;
  totalShare: number;
  netBalance: number; // positive = owed money, negative = owes money
}

export interface FriendBalanceSummary {
  id: string;
  name: string;
  email: string;
  netBalance: number; // positive = they owe you, negative = you owe them
  byGroup: Array<{ groupId: string; groupName: string; balance: number }>;
  sharedTxCount: number;
}

export interface CashFlowSummary {
  periodMonth: string;
  incomeTotal: number;
  cashIn: number;
  cashOut: number;
  netCashFlow: number;
  personalSpending: number;
  grossSharedPaidByMe: number;
  reimbursementsReceived: number;
  settlementsPaid: number;
  jointExtraPaid: number;
  jointReimbursed: number;
  realSavings: number;
  savingsRate: number;
}

export interface BudgetStatus {
  budget: BudgetRecord;
  spent: number;
  remaining: number;
  percentUsed: number;
  state: 'on_track' | 'near_limit' | 'over_budget';
}
