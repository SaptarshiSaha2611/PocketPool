import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceRecurringDate,
  distributeEqualSplits,
  distributePercentSplits,
  isoWeekdayName,
  makeSafeCategorySlug,
  recurringAnnualEquivalent,
  recurringMonthlyEquivalent,
  splitCategoryPath,
  validateCategoryName,
  validateSplits,
} from '../src/lib/validation.ts';
import { MAX_AMOUNT, MAX_SPLITS } from '../src/lib/constants.ts';

test('distributeEqualSplits allocates remainders so total matches exactly', () => {
  const splits = distributeEqualSplits(100, [
    { memberId: 'self', memberName: 'Alice', isSelf: true },
    { memberId: 'm2', memberName: 'Bob', isSelf: false },
    { memberId: 'm3', memberName: 'Cara', isSelf: false },
  ]);
  const sum = Math.round(splits.reduce((acc, s) => acc + s.amount, 0) * 100) / 100;
  assert.equal(sum, 100);
  assert.deepEqual(
    splits.map((s) => s.amount),
    [33.34, 33.33, 33.33]
  );
});

test('distributePercentSplits closes rounding drift on the final participant', () => {
  const splits = distributePercentSplits(100, [
    { memberId: 'self', memberName: 'Alice', isSelf: true, percent: 33.3 },
    { memberId: 'm2', memberName: 'Bob', isSelf: false, percent: 33.3 },
    { memberId: 'm3', memberName: 'Cara', isSelf: false, percent: 33.4 },
  ]);
  const sum = Math.round(splits.reduce((acc, s) => acc + s.amount, 0) * 100) / 100;
  assert.equal(sum, 100);
});

test('validateSplits rejects mismatched totals, excessive participants, and invalid amounts', () => {
  assert.match(
    validateSplits(100, [
      { memberId: 'self', memberName: 'Alice', isSelf: true, amount: 40 },
      { memberId: 'm2', memberName: 'Bob', isSelf: false, amount: 40 },
    ]) || '',
    /must equal/i
  );

  const tooMany = Array.from({ length: MAX_SPLITS + 1 }, (_, i) => ({
    memberId: `m${i}`,
    memberName: `Person ${i}`,
    isSelf: i === 0,
    amount: 1,
  }));
  assert.match(validateSplits(tooMany.length, tooMany) || '', /at most/i);

  assert.match(
    validateSplits(MAX_AMOUNT + 1, [
      { memberId: 'self', memberName: 'Alice', isSelf: true, amount: MAX_AMOUNT + 1 },
    ]) || '',
    /10,000,000/
  );
});

test('advanceRecurringDate handles daily/weekly rollover and clamps end-of-month dates', () => {
  assert.equal(advanceRecurringDate('2026-01-31', 'daily', 31), '2026-02-01');
  assert.equal(advanceRecurringDate('2024-02-28', 'daily', 28), '2024-02-29');
  assert.equal(advanceRecurringDate('2026-12-31', 'daily', 31), '2027-01-01');
  assert.equal(recurringMonthlyEquivalent(10, 'daily'), 300);
  assert.equal(recurringAnnualEquivalent(10, 'daily'), 3650);
  assert.equal(advanceRecurringDate('2026-01-29', 'weekly', 29), '2026-02-05');
  assert.equal(advanceRecurringDate('2024-02-25', 'weekly', 25), '2024-03-03');
  assert.equal(advanceRecurringDate('2026-12-28', 'weekly', 28), '2027-01-04');
  assert.equal(recurringMonthlyEquivalent(100, 'weekly'), 433.33);
  assert.equal(recurringAnnualEquivalent(100, 'weekly'), 5200);
  assert.equal(isoWeekdayName('2026-12-29'), 'Tuesday');
  assert.equal(isoWeekdayName('2026-01-01'), 'Thursday');
  assert.equal(advanceRecurringDate('2026-01-31', 'monthly', 31), '2026-02-28');
  assert.equal(advanceRecurringDate('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(advanceRecurringDate('2024-01-31', 'monthly', 31), '2024-02-29');
  assert.equal(advanceRecurringDate('2026-03-15', 'quarterly', 15), '2026-06-15');
  assert.equal(advanceRecurringDate('2026-06-15', 'half_yearly', 15), '2026-12-15');
  assert.equal(advanceRecurringDate('2026-01-10', 'yearly', 10), '2027-01-10');
});

test('category validation and path helpers', () => {
  assert.equal(validateCategoryName('Groceries:Organic'), null);
  assert.ok(validateCategoryName(''));
  assert.ok(validateCategoryName('Bad <script>'));
  assert.deepEqual(splitCategoryPath('Transport:Fuel'), { parent: 'Transport', sub: 'Fuel' });
  assert.deepEqual(splitCategoryPath('Dining'), { parent: 'Dining', sub: '' });
  assert.equal(makeSafeCategorySlug('Dining:Coffee Shop'), 'dining_coffee_shop');
});
