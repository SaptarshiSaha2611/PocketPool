import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCategoryTree, filterCategoryTree } from '../src/components/categories/categoryTree';
import type { CustomCategoryRecord } from '../src/types';

test('buildCategoryTree groups subcategories under their respective parent', () => {
  const builtIn = ['Dining', 'Groceries', 'Shopping'];
  const custom: CustomCategoryRecord[] = [
    { id: 'c1', ownerId: 'u1', name: 'Shopping:Clothes', kind: 'expense' },
    { id: 'c2', ownerId: 'u1', name: 'Shopping:Electronics', kind: 'expense' },
    { id: 'c3', ownerId: 'u1', name: 'Investments', kind: 'expense' },
    { id: 'c4', ownerId: 'u1', name: 'Investments:Stocks', kind: 'expense' },
  ];

  const tree = buildCategoryTree(builtIn, custom, '', new Set());
  const shoppingNode = tree.find((n) => n.parent === 'Shopping');
  assert.ok(shoppingNode);
  assert.equal(shoppingNode.isBuiltIn, true);
  assert.equal(shoppingNode.subcategories.length, 2);
  assert.deepEqual(
    shoppingNode.subcategories.map((s) => s.subName),
    ['Clothes', 'Electronics']
  );

  const investmentsNode = tree.find((n) => n.parent === 'Investments');
  assert.ok(investmentsNode);
  assert.equal(investmentsNode.isBuiltIn, false);
  assert.ok(investmentsNode.customParentRecord);
  assert.equal(investmentsNode.subcategories.length, 1);
  assert.equal(investmentsNode.subcategories[0].subName, 'Stocks');
});

test('filterCategoryTree filters both parent category and subcategory names', () => {
  const builtIn = ['Dining', 'Groceries', 'Shopping'];
  const custom: CustomCategoryRecord[] = [
    { id: 'c1', ownerId: 'u1', name: 'Shopping:Clothes', kind: 'expense' },
    { id: 'c2', ownerId: 'u1', name: 'Groceries:Vegetables', kind: 'expense' },
  ];

  const tree = buildCategoryTree(builtIn, custom, '', new Set());

  // Filter by subcategory keyword 'veg'
  const vegMatch = filterCategoryTree(tree, 'veg');
  assert.equal(vegMatch.length, 1);
  assert.equal(vegMatch[0].parent, 'Groceries');
  assert.equal(vegMatch[0].subcategories[0].subName, 'Vegetables');

  // Filter by parent keyword 'din'
  const dineMatch = filterCategoryTree(tree, 'din');
  assert.equal(dineMatch.length, 1);
  assert.equal(dineMatch[0].parent, 'Dining');
});

test('buildCategoryTree hides deleted built-in categories and ignores hidden tombstones', async () => {
  const {
    createVirtualBuiltInRecord,
    getActiveCustomCategories,
    getHiddenBuiltInRecords,
    getVisibleBuiltInOptions,
    isVirtualBuiltInRecord,
  } = await import('../src/components/categories/categoryTree');

  const builtIn = ['Dining', 'Groceries', 'Shopping'];
  const custom: CustomCategoryRecord[] = [
    {
      id: 'builtin_hide_expense_dining',
      ownerId: 'u1',
      name: 'Dining',
      kind: 'expense',
      hidden: true,
    },
    { id: 'c1', ownerId: 'u1', name: 'Food & Dining', kind: 'expense' },
  ];

  const tree = buildCategoryTree(builtIn, custom, '', new Set());
  assert.equal(tree.some((n) => n.parent === 'Dining'), false);
  assert.equal(tree.some((n) => n.parent === 'Food & Dining'), true);
  assert.equal(tree.some((n) => n.parent === 'Groceries'), true);

  // When editing a transaction that still uses the deleted built-in, keep it visible for selection
  const treeWithCurrent = buildCategoryTree(builtIn, custom, 'Dining', new Set());
  assert.equal(treeWithCurrent.some((n) => n.parent === 'Dining'), true);

  assert.equal(getActiveCustomCategories(custom).length, 1);
  assert.equal(getHiddenBuiltInRecords(custom, 'expense').length, 1);
  assert.deepEqual(getVisibleBuiltInOptions(builtIn, custom, 'expense'), ['Groceries', 'Shopping']);

  const virtualRec = createVirtualBuiltInRecord('expense', 'Groceries');
  assert.equal(isVirtualBuiltInRecord(virtualRec), true);
  assert.equal(isVirtualBuiltInRecord(custom[1]), false);
});

