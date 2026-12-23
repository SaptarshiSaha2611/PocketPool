import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBudgetStatuses,
  computeCashFlow,
  computeCategoryBreakdown,
  computeSimplifiedTransfers,
} from '../src/lib/accounting.ts';
import type { BudgetRecord, GroupMemberBalance, TransactionRecord } from '../src/types.ts';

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
