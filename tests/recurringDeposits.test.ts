import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addMonthsToIso,
  calculateRdMaturity,
  collectRdCategoryStats,
  computeTenureMonths,
  extractRdDisplayName,
  getUnconfiguredRdCategories,
  isRdCategoryName,
} from '../src/lib/recurringDeposits';
import type { CustomCategoryRecord, RecurringDepositRecord, TransactionRecord } from '../src/types';

test('isRdCategoryName matches RD categories and avoids false positives', () => {
  assert.equal(isRdCategoryName('Savings:Rd home repairing'), true);
  assert.equal(isRdCategoryName('Savings:Rd Puja savings'), true);
  assert.equal(isRdCategoryName('Savings:Rd self development'), true);
  assert.equal(isRdCategoryName('Savings:Rd travels savings'), true);
  assert.equal(isRdCategoryName('RD - Emergency'), true);
  assert.equal(isRdCategoryName('RD'), true);

  assert.equal(isRdCategoryName('Education:Reading'), false);
  assert.equal(isRdCategoryName('Home:Garden'), false);
  assert.equal(isRdCategoryName('Groceries'), false);
});

test('extractRdDisplayName extracts subcategory label cleanly', () => {
  assert.equal(extractRdDisplayName('Savings:Rd home repairing'), 'Rd home repairing');
  assert.equal(extractRdDisplayName('RD Puja'), 'RD Puja');
});

test('computeTenureMonths handles anniversary and inclusive year-end dates', () => {
  assert.equal(computeTenureMonths('2026-01-01', '2027-01-01'), 12);
  assert.equal(computeTenureMonths('2026-01-01', '2026-12-31'), 12);
  assert.equal(computeTenureMonths('2026-04-01', '2027-03-31'), 12);
  assert.equal(computeTenureMonths('2026-01-15', '2027-07-15'), 18);
  assert.equal(computeTenureMonths('2026-01-01', '2026-06-30'), 6);
  assert.equal(computeTenureMonths('2026-05-01', '2026-04-01'), 0);
});

test('addMonthsToIso clamps end-of-month days accurately', () => {
  assert.equal(addMonthsToIso('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsToIso('2026-01-15', 12), '2027-01-15');
  assert.equal(addMonthsToIso('2026-03-10', 6), '2026-09-10');
});

test('calculateRdMaturity matches standard quarterly compounded RD maturity formula', () => {
  // Rs 5,000/month for 12 months at 7% p.a., quarterly compounding
  // Standard Indian bank RD result is ~62,310 - 62,312
  const calc = calculateRdMaturity({
    monthlyAmount: 5000,
    interestRate: 7,
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    compounding: 'quarterly',
    referenceDate: '2026-06-15',
  });

  assert.equal(calc.tenureMonths, 12);
  assert.equal(calc.totalInvested, 60000);
  assert.ok(calc.maturityAmount >= 62300 && calc.maturityAmount <= 62320, `Got ${calc.maturityAmount}`);
  assert.equal(calc.interestEarned, Math.round((calc.maturityAmount - calc.totalInvested) * 100) / 100);
  assert.equal(calc.elapsedInstallments, 6);
  assert.equal(calc.remainingInstallments, 6);
  assert.equal(calc.isMatured, false);
  assert.equal(calc.isUpcoming, false);
  assert.ok(calc.estimatedCurrentValue > 30000);
});

test('calculateRdMaturity handles zero interest and matured state', () => {
  const calc = calculateRdMaturity({
    monthlyAmount: 2000,
    interestRate: 0,
    startDate: '2025-01-01',
    endDate: '2026-01-01',
    compounding: 'quarterly',
    referenceDate: '2026-12-28',
  });

  assert.equal(calc.totalInvested, 24000);
  assert.equal(calc.interestEarned, 0);
  assert.equal(calc.maturityAmount, 24000);
  assert.equal(calc.isMatured, true);
  assert.equal(calc.progressPct, 100);
  assert.equal(calc.remainingInstallments, 0);
});

test('collectRdCategoryStats discovers Savings RD subcategories and filters configured ones', () => {
  const categories: CustomCategoryRecord[] = [
    { id: 'c1', ownerId: 'u1', name: 'Savings:Rd home repairing', kind: 'expense' },
    { id: 'c2', ownerId: 'u1', name: 'Savings:Rd Puja savings', kind: 'expense' },
    { id: 'c3', ownerId: 'u1', name: 'Savings:Emergency Fund', kind: 'expense' },
    { id: 'c4', ownerId: 'u1', name: 'Savings:Rd old', kind: 'expense', hidden: true },
  ];

  const tx = (id: string, category: string, amount: number, date: string): TransactionRecord => ({
    id,
    ownerId: 'u1',
    type: 'expense',
    title: id,
    amount,
    personalShare: amount,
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
  });

  const stats = collectRdCategoryStats(categories, [
    tx('t1', 'Savings:Rd home repairing', 3000, '2026-10-01'),
    tx('t2', 'Savings:Rd home repairing', 3500, '2026-11-01'),
    tx('t3', 'Savings:Rd Puja savings', 2000, '2026-12-01'),
  ]);

  assert.equal(stats.size, 2);
  const home = stats.get('savings:rd home repairing');
  assert.ok(home);
  assert.equal(home.actualContributed, 6500);
  assert.equal(home.transactionCount, 2);
  assert.equal(home.earliestDate, '2026-10-01');
  assert.equal(home.latestAmount, 3500);

  const saved: RecurringDepositRecord[] = [
    {
      id: 'rd1',
      ownerId: 'u1',
      name: 'Rd home repairing',
      category: 'Savings:Rd home repairing',
      monthlyAmount: 3500,
      interestRate: 7,
      compounding: 'quarterly',
      startDate: '2026-10-01',
      endDate: '2027-10-01',
      notes: '',
    },
  ];

  const unconfigured = getUnconfiguredRdCategories(stats, saved);
  assert.equal(unconfigured.length, 1);
  assert.equal(unconfigured[0].displayName, 'Rd Puja savings');
});
