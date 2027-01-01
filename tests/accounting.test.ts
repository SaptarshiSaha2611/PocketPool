import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBudgetStatuses,
  computeCashFlow,
  computeCategoryBreakdown,
  computeExpenseUserImpact,
  computeFriendBalances,
  computeGroupSummary,
  computeJointAccountSummary,
  computeSimplifiedTransfers,
  formatMonthHeading,
  formatShortDateParts,
  projectJointEntriesForUser,
} from '../src/lib/accounting.ts';
import type {
  BudgetRecord,
  GroupMemberBalance,
  GroupMemberRecord,
  GroupRecord,
  JointAccountEntryRecord,
  JointAccountMemberRecord,
  JointAccountRecord,
  TransactionRecord,
} from '../src/types.ts';
import {
  JOINT_POOL_MEMBER_ID,
  JOINT_POOL_MEMBER_NAME,
  JOINT_REIMBURSEMENT_CATEGORY,
} from '../src/lib/validation.ts';

function tx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: 'tx_1',
    ownerId: 'u1',
    type: 'expense',
    title: 'Sample',
    amount: 0,
    personalShare: 0,
    category: 'Dining',
    date: '2026-05-10',
    notes: '',
    isShared: false,
    groupId: '',
    groupName: '',
    paidByMemberId: 'self',
    paidByMemberName: 'Alice',
    splitMethod: 'none',
    splits: [],
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementDirection: 'none',
    ...overrides,
  };
}

test('computeCashFlow separates personal spending from gross cash outflow', () => {
  const rows: TransactionRecord[] = [
    tx({ id: '1', type: 'income', category: 'Salary', amount: 1000 }),
    tx({
      id: '2',
      type: 'expense',
      category: 'Dining',
      amount: 120,
      personalShare: 60,
      isShared: true,
      paidByMemberId: 'self',
    }),
    tx({
      id: '3',
      type: 'settlement',
      category: 'Settlement',
      amount: 40,
      settlementDirection: 'received_from_them',
    }),
    tx({
      id: '4',
      type: 'expense',
      category: 'Groceries',
      amount: 50,
      personalShare: 50,
      date: '2026-04-10',
    }),
  ];

  const cf = computeCashFlow(rows, '2026-05');
  assert.equal(cf.incomeTotal, 1000);
  assert.equal(cf.cashIn, 1040);
  assert.equal(cf.cashOut, 120);
  assert.equal(cf.netCashFlow, 920);
  assert.equal(cf.personalSpending, 60);
  assert.equal(cf.realSavings, 940);
  assert.equal(cf.savingsRate, 94);
});

test('computeCategoryBreakdown and computeBudgetStatuses use personalShare', () => {
  const rows: TransactionRecord[] = [
    tx({ id: '1', category: 'Dining', amount: 200, personalShare: 80 }),
    tx({ id: '2', category: 'Dining:Coffee', amount: 20, personalShare: 20 }),
    tx({ id: '3', category: 'Groceries', amount: 100, personalShare: 100 }),
  ];
  const breakdown = computeCategoryBreakdown(rows, '2026-05');
  assert.equal(breakdown[0].category, 'Dining');
  assert.equal(breakdown[0].amount, 100);
  assert.equal(breakdown[0].sharePct, 50);

  const budgets: BudgetRecord[] = [
    { id: 'b1', ownerId: 'u1', category: 'Dining', monthlyLimit: 100 },
  ];
  const statuses = computeBudgetStatuses(budgets, rows, '2026-05');
  assert.equal(statuses[0].spent, 100);
  assert.equal(statuses[0].percentUsed, 100);
  assert.equal(statuses[0].state, 'near_limit');
});

test('computeSimplifiedTransfers minimizes transfers between debtors and creditors', () => {
  const balances: GroupMemberBalance[] = [
    { memberId: 'a', name: 'Alice', email: 'a@example.com', isSelf: true, totalPaid: 90, totalShare: 30, netBalance: 60 },
    { memberId: 'b', name: 'Bob', email: 'b@example.com', isSelf: false, totalPaid: 0, totalShare: 30, netBalance: -30 },
    { memberId: 'c', name: 'Cara', email: 'c@example.com', isSelf: false, totalPaid: 0, totalShare: 30, netBalance: -30 },
  ];
  const transfers = computeSimplifiedTransfers(balances);
  assert.equal(transfers.length, 2);
  const totalTransferred = transfers.reduce((s, t) => s + t.amount, 0);
  assert.equal(totalTransferred, 60);
});

test('computeJointAccountSummary reconciles balance, parent categories, and period member stats', () => {
  const account: JointAccountRecord = {
    id: 'ja_1',
    createdByUid: 'u1',
    name: 'Family Pool',
    institution: 'HDFC',
    description: '',
    openingBalance: 1000,
    memberEmails: ['a@example.com', 'b@example.com'],
  };
  const members: JointAccountMemberRecord[] = [
    { id: 'm1', accountId: 'ja_1', name: 'Alice', email: 'a@example.com', uid: 'u1' },
    { id: 'm2', accountId: 'ja_1', name: 'Bob', email: 'b@example.com', uid: 'u2' },
  ];
  const entries: JointAccountEntryRecord[] = [
    // Prior month
    {
      id: 'e0',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u1',
      createdByEmail: 'a@example.com',
      type: 'deposit',
      title: 'April deposit',
      amount: 500,
      category: 'Salary',
      date: '2026-04-01',
      notes: '',
      memberId: 'u1',
      memberName: 'Alice',
      memberEmail: 'a@example.com',
    },
    // Current month (2026-05)
    {
      id: 'e1',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u1',
      createdByEmail: 'a@example.com',
      type: 'deposit',
      title: 'May salary',
      amount: 300,
      category: 'Salary',
      date: '2026-05-01',
      notes: '',
      memberId: 'u1',
      memberName: 'Alice',
      memberEmail: 'a@example.com',
    },
    {
      id: 'e2',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u2',
      createdByEmail: 'b@example.com',
      type: 'deposit',
      title: 'May contribution',
      amount: 100,
      category: 'Salary',
      date: '2026-05-02',
      notes: '',
      memberId: 'u2',
      memberName: 'Bob',
      memberEmail: 'b@example.com',
    },
    {
      id: 'e3',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u1',
      createdByEmail: 'a@example.com',
      type: 'expense',
      title: 'Dinner',
      amount: 120,
      category: 'Dining',
      date: '2026-05-05',
      notes: '',
      memberId: JOINT_POOL_MEMBER_ID,
      memberName: JOINT_POOL_MEMBER_NAME,
      memberEmail: '',
    },
    {
      id: 'e4',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u1',
      createdByEmail: 'a@example.com',
      type: 'expense',
      title: 'Coffee',
      amount: 80,
      category: 'Dining:Coffee' as JointAccountEntryRecord['category'],
      date: '2026-05-06',
      notes: '',
      memberId: JOINT_POOL_MEMBER_ID,
      memberName: JOINT_POOL_MEMBER_NAME,
      memberEmail: '',
    },
    {
      id: 'e5',
      accountId: 'ja_1',
      accountName: 'Family Pool',
      createdByUid: 'u2',
      createdByEmail: 'b@example.com',
      type: 'withdrawal',
      title: 'Cash out',
      amount: 50,
      category: 'Transfer',
      date: '2026-05-08',
      notes: '',
      memberId: 'u2',
      memberName: 'Bob',
      memberEmail: 'b@example.com',
    },
  ];

  const summary = computeJointAccountSummary(account, members, entries, '2026-05', 'a@example.com');
  assert.equal(summary.totalDeposits, 900);
  assert.equal(summary.totalExpenses, 200);
  assert.equal(summary.poolExpensesTotal, 200);
  assert.equal(summary.extraExpensesTotal, 0);
  assert.equal(summary.totalWithdrawals, 50);
  assert.equal(summary.currentBalance, 1650); // 1000 + 900 - 200 - 50
  assert.equal(summary.monthDeposits, 400);
  assert.equal(summary.monthExpenses, 200);
  assert.equal(summary.monthWithdrawals, 50);
  assert.equal(summary.monthNet, 150); // 400 - 200 - 50

  // No synthetic "Jointly paid" row in member summaries
  assert.equal(summary.memberSummaries.length, 2);

  // Subcategories roll up to parent identically to personal breakdown
  assert.equal(summary.categoryBreakdown.length, 1);
  assert.equal(summary.categoryBreakdown[0].category, 'Dining');
  assert.equal(summary.categoryBreakdown[0].amount, 200);
  assert.equal(summary.categoryBreakdown[0].sharePct, 100);

  // Member monthly shares sum to 100% and stay distinct from all-time totals
  const alice = summary.memberSummaries.find((m) => m.email === 'a@example.com')!;
  const bob = summary.memberSummaries.find((m) => m.email === 'b@example.com')!;
  assert.equal(alice.depositsTotal, 800);
  assert.equal(alice.depositsMonth, 300);
  assert.equal(alice.contributionShareMonthPct, 75);
  assert.equal(bob.depositsMonth, 100);
  assert.equal(bob.contributionShareMonthPct, 25);
  assert.equal(bob.withdrawalsMonth, 50);
});

test('Jointly paid pool expenses vs extra member out-of-pocket spending and reimbursements', () => {
  const account: JointAccountRecord = {
    id: 'ja_2',
    createdByUid: 'u1',
    name: 'Household',
    institution: 'UCO',
    description: '',
    openingBalance: 0,
    memberEmails: ['saptarshi@example.com', 'subhalakshmi@example.com'],
  };
  const members: JointAccountMemberRecord[] = [
    { id: 'm1', accountId: 'ja_2', name: 'Saptarshi', email: 'saptarshi@example.com', uid: 'u1' },
    { id: 'm2', accountId: 'ja_2', name: 'Subhalakshmi', email: 'subhalakshmi@example.com', uid: 'u2' },
  ];
  const entries: JointAccountEntryRecord[] = [
    {
      id: 'd1', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1', createdByEmail: 'saptarshi@example.com',
      type: 'deposit', title: 'Dec pool', amount: 12500, category: 'Salary', date: '2026-12-01', notes: '',
      memberId: 'u1', memberName: 'Saptarshi', memberEmail: 'saptarshi@example.com',
    },
    {
      id: 'd2', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u2', createdByEmail: 'subhalakshmi@example.com',
      type: 'deposit', title: 'Dec pool', amount: 12500, category: 'Salary', date: '2026-12-01', notes: '',
      memberId: 'u2', memberName: 'Subhalakshmi', memberEmail: 'subhalakshmi@example.com',
    },
    {
      id: 'p1', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1', createdByEmail: 'saptarshi@example.com',
      type: 'expense', title: 'Monthly bills', amount: 25000, category: 'Housing', date: '2026-12-10', notes: '',
      memberId: JOINT_POOL_MEMBER_ID, memberName: JOINT_POOL_MEMBER_NAME, memberEmail: '',
    },
    {
      id: 'x1', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1', createdByEmail: 'saptarshi@example.com',
      type: 'expense', title: 'Extra groceries', amount: 1000, category: 'Groceries', date: '2026-12-26', notes: '',
      memberId: 'u1', memberName: 'Saptarshi', memberEmail: 'saptarshi@example.com',
    },
    {
      id: 'x2', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u2', createdByEmail: 'subhalakshmi@example.com',
      type: 'expense', title: 'Extra pharmacy', amount: 500, category: 'Health', date: '2026-12-27', notes: '',
      memberId: 'u2', memberName: 'Subhalakshmi', memberEmail: 'subhalakshmi@example.com',
    },
  ];

  const dec = computeJointAccountSummary(account, members, entries, '2026-12', 'saptarshi@example.com');
  assert.equal(dec.currentBalance, 0); // real pool balance is 0, NOT -1500
  assert.equal(dec.monthExpenses, 26500);
  assert.equal(dec.poolExpensesMonth, 25000);
  assert.equal(dec.extraExpensesMonth, 1500);
  assert.equal(dec.monthNet, 0); // 25000 - 25000
  assert.equal(dec.totalOwedToMembers, 1500);
  assert.equal(dec.memberSummaries.find((m) => m.name === 'Saptarshi')!.owedBalance, 1000);
  assert.equal(dec.memberSummaries.find((m) => m.name === 'Subhalakshmi')!.owedBalance, 500);

  // Next month deposit + reimburse Saptarshi & Subhalakshmi
  const withReimburse: JointAccountEntryRecord[] = [
    ...entries,
    {
      id: 'd3', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1', createdByEmail: 'saptarshi@example.com',
      type: 'deposit', title: 'Jan pool', amount: 12500, category: 'Salary', date: '2027-01-01', notes: '',
      memberId: 'u1', memberName: 'Saptarshi', memberEmail: 'saptarshi@example.com',
    },
    {
      id: 'd4', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u2', createdByEmail: 'subhalakshmi@example.com',
      type: 'deposit', title: 'Jan pool', amount: 12500, category: 'Salary', date: '2027-01-01', notes: '',
      memberId: 'u2', memberName: 'Subhalakshmi', memberEmail: 'subhalakshmi@example.com',
    },
    {
      id: 'r1', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1', createdByEmail: 'saptarshi@example.com',
      type: 'withdrawal', title: 'Reimbursement to Saptarshi', amount: 1000, category: JOINT_REIMBURSEMENT_CATEGORY,
      date: '2027-01-02', notes: '', memberId: 'u1', memberName: 'Saptarshi', memberEmail: 'saptarshi@example.com',
    },
    {
      id: 'r2', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u2', createdByEmail: 'subhalakshmi@example.com',
      type: 'withdrawal', title: 'Reimbursement to Subhalakshmi', amount: 500, category: JOINT_REIMBURSEMENT_CATEGORY,
      date: '2027-01-02', notes: '', memberId: 'u2', memberName: 'Subhalakshmi', memberEmail: 'subhalakshmi@example.com',
    },
  ];
  const jan = computeJointAccountSummary(account, members, withReimburse, '2027-01', 'saptarshi@example.com');
  assert.equal(jan.currentBalance, 23500); // 25000 - 1000 - 500
  assert.equal(jan.totalOwedToMembers, 0);
  assert.equal(jan.memberSummaries.find((m) => m.name === 'Saptarshi')!.owedBalance, 0);
  assert.equal(jan.memberSummaries.find((m) => m.name === 'Subhalakshmi')!.owedBalance, 0);

  // Verify Saptarshi's personal cash flow reflects extra ₹1,000 out in Dec and ₹1,000 back in Jan
  const saptarshiProjected = projectJointEntriesForUser(
    { ja_2: withReimburse },
    'saptarshi@example.com',
    'u1'
  );
  assert.equal(saptarshiProjected.length, 2); // only Saptarshi's extra expense + reimbursement

  const saptarshiLedger: TransactionRecord[] = [
    tx({ id: 'inc_dec', ownerId: 'u1', type: 'income', category: 'Salary', amount: 50000, date: '2026-12-01' }),
    tx({ id: 'pers_dec', ownerId: 'u1', type: 'expense', category: 'Dining', amount: 2000, personalShare: 2000, date: '2026-12-05' }),
    ...saptarshiProjected,
  ];
  const decCf = computeCashFlow(saptarshiLedger, '2026-12');
  assert.equal(decCf.personalSpending, 2000); // joint extra does NOT inflate personal spending
  assert.equal(decCf.cashOut, 3000); // 2000 personal + 1000 extra paid in joint
  assert.equal(decCf.jointExtraPaid, 1000);
  assert.equal(decCf.netCashFlow, 47000); // 50000 - 3000

  const janCf = computeCashFlow(saptarshiLedger, '2027-01');
  assert.equal(janCf.incomeTotal, 0); // reimbursement does NOT inflate salary income
  assert.equal(janCf.jointReimbursed, 1000);
  assert.equal(janCf.netCashFlow, 1000); // ₹1,000 restored to Saptarshi

  // Joint account does NOT appear as a personal friend balance
  assert.equal(computeFriendBalances(saptarshiLedger, [], [], {}).length, 0);

  // Even a legacy pool-paid expense carrying creator email is NOT deducted from Saptarshi
  const withLegacyPoolEmail = projectJointEntriesForUser(
    {
      ja_2: [
        {
          id: 'legacy_pool', accountId: 'ja_2', accountName: 'Household', createdByUid: 'u1',
          createdByEmail: 'saptarshi@example.com', type: 'expense', title: 'Rent', amount: 15000,
          category: 'Housing', date: '2026-12-03', notes: '', memberId: JOINT_POOL_MEMBER_ID,
          memberName: JOINT_POOL_MEMBER_NAME, memberEmail: 'saptarshi@example.com',
        },
      ],
    },
    'saptarshi@example.com',
    'u1'
  );
  assert.equal(withLegacyPoolEmail.length, 0);
});

test('computeGroupSummary respects simplifyDebts flag (simplified vs direct pairwise transfers)', () => {
  const members: GroupMemberRecord[] = [
    { id: 'm_self', ownerId: 'u1', groupId: 'g1', name: 'Saptarshi', email: 's@example.com', isSelf: true },
    { id: 'm_bob', ownerId: 'u1', groupId: 'g1', name: 'Bob', email: 'b@example.com', isSelf: false },
    { id: 'm_carol', ownerId: 'u1', groupId: 'g1', name: 'Carol', email: 'c@example.com', isSelf: false },
  ];

  // Saptarshi paid 100 solely for Bob; Bob paid 100 solely for Carol
  const txs: TransactionRecord[] = [
    tx({
      id: 't1',
      amount: 100,
      personalShare: 0,
      isShared: true,
      groupId: 'g1',
      groupName: 'Trip',
      paidByMemberId: 'self',
      paidByMemberName: 'Saptarshi',
      splitMethod: 'exact',
      splits: [
        { memberId: 'self', memberName: 'Saptarshi', isSelf: true, amount: 0 },
        { memberId: 'm_bob', memberName: 'Bob', isSelf: false, amount: 100 },
      ],
    }),
    tx({
      id: 't2',
      amount: 100,
      personalShare: 0,
      isShared: true,
      groupId: 'g1',
      groupName: 'Trip',
      paidByMemberId: 'm_bob',
      paidByMemberName: 'Bob',
      splitMethod: 'exact',
      splits: [
        { memberId: 'm_bob', memberName: 'Bob', isSelf: false, amount: 0 },
        { memberId: 'm_carol', memberName: 'Carol', isSelf: false, amount: 100 },
      ],
    }),
  ];

  const baseGroup: GroupRecord = {
    id: 'g1',
    ownerId: 'u1',
    name: 'Trip',
    category: 'Trip',
    description: '',
    defaultSplit: 'equal',
    simplifyDebts: true,
  };

  const simplified = computeGroupSummary(baseGroup, members, txs);
  assert.equal(simplified.isSimplified, true);
  assert.equal(simplified.simplifiedTransfers.length, 1);
  assert.equal(simplified.simplifiedTransfers[0].fromId, 'm_carol');
  assert.equal(simplified.simplifiedTransfers[0].toId, 'self');
  assert.equal(simplified.simplifiedTransfers[0].amount, 100);

  const direct = computeGroupSummary({ ...baseGroup, simplifyDebts: false }, members, txs);
  assert.equal(direct.isSimplified, false);
  assert.equal(direct.simplifiedTransfers.length, 2);
});

test('computeExpenseUserImpact returns Splitwise-style labels and amounts', () => {
  const lent = computeExpenseUserImpact(
    tx({
      amount: 34000,
      personalShare: 17000,
      isShared: true,
      paidByMemberId: 'self',
    })
  );
  assert.deepEqual(lent, { label: 'you lent', amount: 17000, tone: 'positive' });

  const borrowed = computeExpenseUserImpact(
    tx({
      amount: 4000,
      personalShare: 4000,
      isShared: true,
      paidByMemberId: 'm_subha',
    })
  );
  assert.deepEqual(borrowed, { label: 'you borrowed', amount: 4000, tone: 'negative' });

  const notInvolved = computeExpenseUserImpact(
    tx({
      amount: 500,
      personalShare: 0,
      isShared: true,
      paidByMemberId: 'm_other',
    })
  );
  assert.deepEqual(notInvolved, { label: 'not involved', amount: 0, tone: 'neutral' });

  const paidSettlement = computeExpenseUserImpact(
    tx({
      type: 'settlement',
      amount: 1200,
      personalShare: 0,
      settlementDirection: 'paid_to_them',
    })
  );
  assert.deepEqual(paidSettlement, { label: 'you paid', amount: 1200, tone: 'positive' });
});

test('formatMonthHeading and formatShortDateParts format Splitwise list headers cleanly', () => {
  assert.equal(formatMonthHeading('2026-11-05'), 'November 2026');
  assert.deepEqual(formatShortDateParts('2026-11-05'), { month: 'Nov', day: '05' });
});

