import assert from 'node:assert/strict';
import test from 'node:test';
import { computeBudgetStatuses } from '../src/lib/accounting';
import type { BudgetRecord, TransactionRecord } from '../src/types';

function makeTx(
  id: string,
  category: string,
  personalShare: number,
  date = '2026-12-15'
): TransactionRecord {
  return {
    id,
    ownerId: 'u1',
    type: 'expense',
    title: id,
    amount: personalShare,
    personalShare,
    category,
    date,
    notes: '',
    isShared: false,
    groupId: '',
    groupName: '',
    paidByMemberId: 'self',
    paidByMemberName: 'Me',
    splitMethod: 'none',
    splits: [],
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementDirection: 'none',
  };
}

test('computeBudgetStatuses accurately detects over_budget including tiny overages', () => {
  const budgets: BudgetRecord[] = [
    { id: 'b1', ownerId: 'u1', category: 'Groceries', monthlyLimit: 5000 },
    { id: 'b2', ownerId: 'u1', category: 'Dining', monthlyLimit: 2000 },
    { id: 'b3', ownerId: 'u1', category: 'Travel', monthlyLimit: 10000 },
    { id: 'b4', ownerId: 'u1', category: 'Shopping', monthlyLimit: 1000000 },
  ];

  const txs: TransactionRecord[] = [
    makeTx('t1', 'Groceries', 5750), // 115% -> over_budget
    makeTx('t2', 'Dining', 1700), // 85% -> near_limit
    makeTx('t3', 'Travel', 3000), // 30% -> on_track
    makeTx('t4', 'Shopping', 1000001), // > monthlyLimit even though rounded % is 100
  ];

  const statuses = computeBudgetStatuses(budgets, txs, '2026-12');
  const byCat = new Map(statuses.map((s) => [s.budget.category, s]));

  assert.equal(byCat.get('Groceries')?.state, 'over_budget');
  assert.equal(byCat.get('Groceries')?.remaining, -750);
  assert.equal(byCat.get('Groceries')?.percentUsed, 115);

  assert.equal(byCat.get('Dining')?.state, 'near_limit');
  assert.equal(byCat.get('Dining')?.remaining, 300);

  assert.equal(byCat.get('Travel')?.state, 'on_track');

  assert.equal(byCat.get('Shopping')?.state, 'over_budget');
  assert.equal(byCat.get('Shopping')?.remaining, -1);
});

test('computeBudgetStatuses matches parent and exact subcategory budgets independently', () => {
  const budgets: BudgetRecord[] = [
    { id: 'b1', ownerId: 'u1', category: 'Expenditure', monthlyLimit: 4000 },
    { id: 'b2', ownerId: 'u1', category: 'Expenditure:Internet bill', monthlyLimit: 500 },
  ];

  const txs: TransactionRecord[] = [
    makeTx('t1', 'Expenditure:Internet bill', 600),
    makeTx('t2', 'Expenditure:Electricity', 3500),
  ];

  const statuses = computeBudgetStatuses(budgets, txs, '2026-12');
  const byCat = new Map(statuses.map((s) => [s.budget.category, s]));

  assert.equal(byCat.get('Expenditure:Internet bill')?.state, 'over_budget');
  assert.equal(byCat.get('Expenditure:Internet bill')?.remaining, -100);
  assert.equal(byCat.get('Expenditure')?.state, 'over_budget');
  assert.equal(byCat.get('Expenditure')?.remaining, -100);
});
