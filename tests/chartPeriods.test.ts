import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PERIOD_OPTIONS,
  getLastWorkingDayOfMonth,
  getPeriodRange,
} from '../src/components/charts/chartPeriods';

test('PERIOD_OPTIONS includes last_working_day right after this_month', () => {
  const values = PERIOD_OPTIONS.map((o) => o.value);
  const idx = values.indexOf('this_month');
  assert.ok(idx >= 0);
  assert.equal(values[idx + 1], 'last_working_day');
  assert.equal(PERIOD_OPTIONS[idx + 1].label, 'Last working day of the month');
});

test('getLastWorkingDayOfMonth keeps weekday month ends unchanged', () => {
  // Dec 31, 2026 is Thursday
  assert.equal(getLastWorkingDayOfMonth(2026, 12), '2026-12-31');
  // Feb 29, 2024 is Thursday (leap year)
  assert.equal(getLastWorkingDayOfMonth(2024, 2), '2024-02-29');
});

test('getLastWorkingDayOfMonth rolls Saturday back to Friday', () => {
  // Oct 31, 2026 is Saturday
  assert.equal(getLastWorkingDayOfMonth(2026, 10), '2026-10-30');
  // Feb 28, 2026 is Saturday
  assert.equal(getLastWorkingDayOfMonth(2026, 2), '2026-02-27');
});

test('getLastWorkingDayOfMonth rolls Sunday back to Friday', () => {
  // Jan 31, 2027 is Sunday
  assert.equal(getLastWorkingDayOfMonth(2027, 1), '2027-01-29');
  // Feb 28, 2027 is Sunday
  assert.equal(getLastWorkingDayOfMonth(2027, 2), '2027-02-26');
});

test('getPeriodRange spans previous month last working day through current month last working day', () => {
  // Dec 2026: prev month end Nov 30, 2026 (Mon), current month end Dec 31, 2026 (Thu)
  assert.deepEqual(getPeriodRange('last_working_day', '2026-12-28', []), {
    start: '2026-11-30',
    end: '2026-12-31',
    daysForAvg: 29,
  });

  // Nov 2026: prev month end Oct 31, 2026 (Sat -> Fri Oct 30), current month end Nov 30, 2026 (Mon)
  assert.deepEqual(getPeriodRange('last_working_day', '2026-11-10', []), {
    start: '2026-10-30',
    end: '2026-11-30',
    daysForAvg: 12,
  });

  // Feb 2027 (year/weekend check): Jan 31 (Sun -> Fri Jan 29) through Feb 28 (Sun -> Fri Feb 26)
  assert.deepEqual(getPeriodRange('last_working_day', '2027-02-28', []), {
    start: '2027-01-29',
    end: '2027-02-26',
    daysForAvg: 29,
  });

  // Jan 2027 (year rollover): Dec 31, 2026 (Thu) through Jan 29, 2027 (Fri)
  assert.deepEqual(getPeriodRange('last_working_day', '2027-01-15', []), {
    start: '2026-12-31',
    end: '2027-01-29',
    daysForAvg: 16,
  });
});

test('PERIOD_OPTIONS includes next_month and getPeriodRange handles rollover and leap years', () => {
  const nextOption = PERIOD_OPTIONS.find((o) => o.value === 'next_month');
  assert.deepEqual(nextOption, { value: 'next_month', label: 'Next month' });

  // Dec 2026 -> Jan 2027 (year rollover)
  assert.deepEqual(getPeriodRange('next_month', '2026-12-29', []), {
    start: '2027-01-01',
    end: '2027-01-31',
    daysForAvg: 31,
  });

  // Jan 2027 -> Feb 2027 (non-leap year)
  assert.deepEqual(getPeriodRange('next_month', '2027-01-10', []), {
    start: '2027-02-01',
    end: '2027-02-28',
    daysForAvg: 28,
  });

  // Jan 2024 -> Feb 2024 (leap year)
  assert.deepEqual(getPeriodRange('next_month', '2024-01-15', []), {
    start: '2024-02-01',
    end: '2024-02-29',
    daysForAvg: 29,
  });
});

