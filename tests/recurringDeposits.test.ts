import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addMonthsToIso,
  calculateDepositMaturity,
  calculateFdMaturity,
  calculateLiveHoldingValue,
  calculateRdMaturity,
  calculateSipMaturity,
  collectRdCategoryStats,
  computeTenureMonths,
  detectDepositTypeFromCategory,
  extractRdDisplayName,
  getUnconfiguredRdCategories,
  isFdCategoryName,
  isRdCategoryName,
  isSipCategoryName,
  isStockCategoryName,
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

test('isFdCategoryName and detectDepositTypeFromCategory distinguish FD and RD without false positives', () => {
  assert.equal(isFdCategoryName('Savings:Fd emergency'), true);
  assert.equal(isFdCategoryName('Savings:FD Tax Saver'), true);
  assert.equal(isFdCategoryName('FD - 2027'), true);
  assert.equal(isFdCategoryName('FD'), true);
  assert.equal(isFdCategoryName('Food'), false);
  assert.equal(isFdCategoryName('Feedback'), false);

  assert.equal(detectDepositTypeFromCategory('Savings:Rd home repairing'), 'rd');
  assert.equal(detectDepositTypeFromCategory('Savings:FD 2027'), 'fd');
  assert.equal(detectDepositTypeFromCategory('Groceries'), null);
});

test('calculateFdMaturity matches standard quarterly compounded FD formula', () => {
  // Rs 100,000 for 1 year at 7% p.a., quarterly compounding = 107,185.90
  const oneYear = calculateFdMaturity({
    principalAmount: 100000,
    interestRate: 7,
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    compounding: 'quarterly',
    referenceDate: '2026-07-02',
  });

  assert.equal(oneYear.depositType, 'fd');
  assert.equal(oneYear.totalInvested, 100000);
  assert.equal(oneYear.maturityAmount, 107185.9);
  assert.equal(oneYear.interestEarned, 7185.9);
  assert.equal(oneYear.isMatured, false);
  assert.equal(oneYear.isUpcoming, false);
  assert.ok(oneYear.progressPct > 49 && oneYear.progressPct < 51);
  assert.ok(oneYear.estimatedCurrentValue > 103000 && oneYear.estimatedCurrentValue < 104000);

  // Unified helper dispatches FD properly
  const viaUnified = calculateDepositMaturity({
    depositType: 'fd',
    monthlyAmount: 100000,
    interestRate: 7,
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    compounding: 'quarterly',
    referenceDate: '2027-01-01',
  });
  assert.equal(viaUnified.maturityAmount, 107185.9);
  assert.equal(viaUnified.isMatured, true);
  assert.equal(viaUnified.progressPct, 100);
});

test('collectRdCategoryStats detects both RD and FD subcategories with accurate depositType', () => {
  const categories: CustomCategoryRecord[] = [
    { id: 'c1', ownerId: 'u1', name: 'Savings:Rd travel', kind: 'expense' },
    { id: 'c2', ownerId: 'u1', name: 'Savings:FD emergency', kind: 'expense' },
  ];

  const stats = collectRdCategoryStats(categories, []);
  const unconfigured = getUnconfiguredRdCategories(stats, []);
  assert.equal(unconfigured.length, 2);
  assert.equal(unconfigured.find((c) => c.displayName === 'Rd travel')?.depositType, 'rd');
  assert.equal(unconfigured.find((c) => c.displayName === 'FD emergency')?.depositType, 'fd');
});

test('isSipCategoryName and isStockCategoryName match expected categories and avoid false positives', () => {
  assert.equal(isSipCategoryName('Savings:SIP Nifty 50'), true);
  assert.equal(isSipCategoryName('Mutual Fund Axis'), true);
  assert.equal(isSipCategoryName('Savings:MF ELSS'), true);
  assert.equal(isSipCategoryName('SIP'), true);
  assert.equal(isSipCategoryName('Gossip'), false);

  assert.equal(isStockCategoryName('Savings:Share market'), true);
  assert.equal(isStockCategoryName('Stocks'), true);
  assert.equal(isStockCategoryName('Savings:Equity Portfolio'), true);
  assert.equal(isStockCategoryName('Savings:ETF Nifty Bees'), true);
  assert.equal(isStockCategoryName('Demat Zerodha'), true);
  assert.equal(isStockCategoryName('Shared dinner'), false);
  assert.equal(isStockCategoryName('Food'), false);

  assert.equal(detectDepositTypeFromCategory('Savings:SIP Nifty 50'), 'sip');
  assert.equal(detectDepositTypeFromCategory('Savings:Share market'), 'stock');
  assert.equal(detectDepositTypeFromCategory('Savings:Stocks'), 'stock');
  assert.equal(detectDepositTypeFromCategory('Shared dinner'), null);
});

test('calculateSipMaturity matches standard annuity-due SIP formula and handles zero rate', () => {
  const sip = calculateSipMaturity({
    monthlyAmount: 5000,
    interestRate: 12,
    startDate: '2026-01-01',
    endDate: '2036-01-01',
    referenceDate: '2031-01-01',
  });

  assert.equal(sip.depositType, 'sip');
  assert.equal(sip.tenureMonths, 120);
  assert.equal(sip.totalInvested, 600000);
  assert.equal(sip.maturityAmount, 1161695.38);
  assert.equal(sip.interestEarned, 561695.38);
  assert.equal(sip.isMatured, false);
  assert.equal(sip.isUpcoming, false);
  assert.equal(sip.hasActualCurrentValue, false);
  assert.ok(sip.estimatedCurrentValue > 300000);

  const zeroRate = calculateSipMaturity({
    monthlyAmount: 1000,
    interestRate: 0,
    startDate: '2025-01-01',
    endDate: '2026-01-01',
    referenceDate: '2026-12-28',
  });

  assert.equal(zeroRate.totalInvested, 12000);
  assert.equal(zeroRate.maturityAmount, 12000);
  assert.equal(zeroRate.interestEarned, 0);
  assert.equal(zeroRate.isMatured, true);
  assert.equal(zeroRate.progressPct, 100);
});

test('calculateDepositMaturity supports Share Market with and without currentValue P&L', () => {
  const withGain = calculateDepositMaturity({
    depositType: 'stock',
    monthlyAmount: 100000,
    interestRate: 12,
    startDate: '2025-01-01',
    endDate: '2028-01-01',
    currentValue: 125000,
    referenceDate: '2026-01-01',
  });

  assert.equal(withGain.depositType, 'stock');
  assert.equal(withGain.totalInvested, 100000);
  assert.equal(withGain.hasActualCurrentValue, true);
  assert.equal(withGain.estimatedCurrentValue, 125000);
  assert.equal(withGain.actualGainLoss, 25000);
  assert.equal(withGain.actualGainLossPct, 25);
  assert.equal(withGain.maturityAmount, 140492.8);

  const withLoss = calculateDepositMaturity({
    depositType: 'stock',
    monthlyAmount: 50000,
    interestRate: 10,
    startDate: '2025-01-01',
    endDate: '2028-01-01',
    currentValue: 42500,
    referenceDate: '2026-01-01',
  });

  assert.equal(withLoss.hasActualCurrentValue, true);
  assert.equal(withLoss.estimatedCurrentValue, 42500);
  assert.equal(withLoss.actualGainLoss, -7500);
  assert.equal(withLoss.actualGainLossPct, -15);

  const withoutCurrentValue = calculateDepositMaturity({
    depositType: 'stock',
    monthlyAmount: 100000,
    interestRate: 12,
    startDate: '2025-01-01',
    endDate: '2028-01-01',
    referenceDate: '2026-01-01',
  });

  assert.equal(withoutCurrentValue.hasActualCurrentValue, false);
  assert.equal(withoutCurrentValue.actualGainLoss, 0);
  assert.equal(withoutCurrentValue.actualGainLossPct, 0);
  assert.ok(withoutCurrentValue.estimatedCurrentValue > 111000 && withoutCurrentValue.estimatedCurrentValue < 113000);
});

test('collectRdCategoryStats and getUnconfiguredRdCategories detect and sort all four investment types', () => {
  const categories: CustomCategoryRecord[] = [
    { id: 'c1', ownerId: 'u1', name: 'Savings:Stocks bluechip', kind: 'expense' },
    { id: 'c2', ownerId: 'u1', name: 'Savings:SIP index', kind: 'expense' },
    { id: 'c3', ownerId: 'u1', name: 'Savings:FD emergency', kind: 'expense' },
    { id: 'c4', ownerId: 'u1', name: 'Savings:Rd travel', kind: 'expense' },
    { id: 'c5', ownerId: 'u1', name: 'Food:Shared dinner', kind: 'expense' },
  ];

  const stats = collectRdCategoryStats(categories, []);
  const unconfigured = getUnconfiguredRdCategories(stats, []);
  assert.deepEqual(
    unconfigured.map((c) => c.depositType),
    ['rd', 'fd', 'sip', 'stock']
  );
  assert.deepEqual(
    unconfigured.map((c) => c.displayName),
    ['Rd travel', 'FD emergency', 'SIP index', 'Stocks bluechip']
  );
});

test('calculateLiveHoldingValue and SIP live currentValue P&L compute accurately', () => {
  assert.equal(calculateLiveHoldingValue(100, 89.4567), 8945.67);
  assert.equal(calculateLiveHoldingValue(0, 100), undefined);
  assert.equal(calculateLiveHoldingValue(10, -5), undefined);
  assert.equal(calculateLiveHoldingValue(undefined, 50), undefined);

  // 5000/mo started 2026-01-01, reference 2026-06-15 -> 6 elapsed installments -> 30,000 invested so far
  const sipLive = calculateDepositMaturity({
    depositType: 'sip',
    monthlyAmount: 5000,
    interestRate: 12,
    startDate: '2026-01-01',
    endDate: '2031-01-01',
    currentValue: 34500,
    referenceDate: '2026-06-15',
  });

  assert.equal(sipLive.hasActualCurrentValue, true);
  assert.equal(sipLive.investedToDate, 30000);
  assert.equal(sipLive.estimatedCurrentValue, 34500);
  assert.equal(sipLive.actualGainLoss, 4500);
  assert.equal(sipLive.actualGainLossPct, 15);
  assert.equal(sipLive.totalInvested, 300000);
});

