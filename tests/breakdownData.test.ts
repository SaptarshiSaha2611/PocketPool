import assert from 'node:assert/strict';
import test from 'node:test';
import { computeBreakdownDonutData } from '../src/components/charts/breakdownData';

test('computeBreakdownDonutData aggregates parents without subcategories', () => {
  const result = computeBreakdownDonutData([
    { category: 'Dining', amount: 150 },
    { category: 'Groceries', amount: 300 },
    { category: 'Dining', amount: 50 },
  ]);

  assert.equal(result.total, 500);
  assert.equal(result.hasAnySubcategory, false);
  assert.equal(result.slices.length, 2);
  assert.equal(result.slices[0].name, 'Groceries');
  assert.equal(result.slices[0].amount, 300);
  assert.equal(result.slices[0].pct, 60);
  assert.equal(result.slices[0].hasExplicitSubcategories, false);
  assert.deepEqual(result.slices[0].subcategories, []);

  assert.equal(result.slices[1].name, 'Dining');
  assert.equal(result.slices[1].amount, 200);
  assert.equal(result.slices[1].pct, 40);
  assert.equal(
    result.subSlices.reduce((sum, s) => sum + s.amount, 0),
    result.total
  );
});

test('computeBreakdownDonutData splits mixed direct and subcategory entries under a parent', () => {
  const result = computeBreakdownDonutData([
    { category: 'Shopping:Clothes', amount: 120 },
    { category: 'Shopping:Electronics', amount: 80 },
    { category: 'Shopping', amount: 50 },
    { category: 'Dining', amount: 250 },
  ]);

  assert.equal(result.total, 500);
  assert.equal(result.hasAnySubcategory, true);

  const shopping = result.slices.find((s) => s.name === 'Shopping');
  assert.ok(shopping);
  assert.equal(shopping.amount, 250);
  assert.equal(shopping.pct, 50);
  assert.equal(shopping.hasExplicitSubcategories, true);
  assert.equal(shopping.subcategories.length, 3);

  assert.deepEqual(
    shopping.subcategories.map((s) => ({ subName: s.subName, name: s.name, amount: s.amount, pct: s.pct })),
    [
      { subName: 'Clothes', name: 'Shopping:Clothes', amount: 120, pct: 24 },
      { subName: 'Electronics', name: 'Shopping:Electronics', amount: 80, pct: 16 },
      { subName: 'General', name: 'Shopping (General)', amount: 50, pct: 10 },
    ]
  );

  // Outer ring sums to total and matches parent order
  const subSum = result.subSlices.reduce((sum, s) => sum + s.amount, 0);
  assert.equal(subSum, 500);
  const subPctSum = result.subSlices.reduce((sum, s) => sum + s.pct, 0);
  assert.equal(subPctSum, 100);
});

test('computeBreakdownDonutData rolls up parents past maxVisible into Other bucket', () => {
  const result = computeBreakdownDonutData(
    [
      { category: 'A', amount: 100 },
      { category: 'B', amount: 90 },
      { category: 'C', amount: 80 },
      { category: 'D', amount: 70 },
      { category: 'E', amount: 60 },
      { category: 'F', amount: 50 },
      { category: 'G:Sub1', amount: 30 },
      { category: 'H', amount: 20 },
    ],
    6
  );

  assert.equal(result.total, 500);
  assert.equal(result.slices.length, 7);

  const other = result.slices[6];
  assert.equal(other.name, 'Other (2)');
  assert.equal(other.isOtherBucket, true);
  assert.equal(other.amount, 50);
  assert.equal(other.pct, 10);
  assert.equal(other.hasExplicitSubcategories, true);
  assert.deepEqual(
    other.subcategories.map((s) => ({ name: s.name, amount: s.amount, pct: s.pct })),
    [
      { name: 'G:Sub1', amount: 30, pct: 6 },
      { name: 'H', amount: 20, pct: 4 },
    ]
  );

  // Outer ring uses a single aligned slice for the Other bucket so totals match
  const subOther = result.subSlices[result.subSlices.length - 1];
  assert.equal(subOther.isOtherBucket, true);
  assert.equal(subOther.amount, 50);
  assert.equal(
    result.subSlices.reduce((sum, s) => sum + s.amount, 0),
    result.total
  );
});

test('computeBreakdownDonutData ignores non-positive and non-finite amounts', () => {
  const result = computeBreakdownDonutData([
    { category: 'Dining', amount: 0 },
    { category: 'Dining', amount: -20 },
    { category: 'Dining', amount: Number.NaN },
    { category: 'Groceries:Produce', amount: 100 },
  ]);

  assert.equal(result.total, 100);
  assert.equal(result.slices.length, 1);
  assert.equal(result.slices[0].name, 'Groceries');
  assert.equal(result.slices[0].subcategories[0].subName, 'Produce');
  assert.equal(result.slices[0].subcategories[0].pct, 100);
});

test('computeBreakdownDonutData assigns distinct colors to subcategories differing from parent', () => {
  const result = computeBreakdownDonutData([
    { category: 'Expenditure:Home loan', amount: 2500 },
    { category: 'Expenditure:Internet bill', amount: 590 },
    { category: 'Expenditure:Test', amount: 100 },
  ]);

  const parent = result.slices[0];
  const subColors = parent.subcategories.map((s) => s.color);
  assert.equal(new Set(subColors).size, 3);
  for (const c of subColors) {
    assert.notEqual(c.toLowerCase(), parent.color.toLowerCase());
  }
});
