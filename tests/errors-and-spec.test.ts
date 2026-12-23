import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AppFirestoreError,
  getUserErrorMessage,
  OperationType,
} from '../src/lib/errors.ts';
import { dirtyDozenCases } from '../firestore.rules.spec.ts';

test('AppFirestoreError exposes structured context and readable messages', () => {
  const permErr = new AppFirestoreError('Permission denied.', {
    operationType: OperationType.UPDATE,
    path: 'users/u1/budgets/b1',
    code: 'permission-denied',
    userId: 'u1',
  });
  assert.equal(permErr.isQuotaError, false);
  assert.equal(permErr.operationType, OperationType.UPDATE);
  assert.equal(getUserErrorMessage(permErr), 'You do not have permission to perform this action.');

  const quotaErr = new AppFirestoreError('Quota exceeded.', {
    operationType: OperationType.LIST,
    path: 'users/u1/transactions',
    code: 'resource-exhausted',
  });
  assert.equal(quotaErr.isQuotaError, true);
  assert.match(getUserErrorMessage(quotaErr), /quota/i);

  assert.equal(getUserErrorMessage(new Error('Custom readable error')), 'Custom readable error');
  assert.equal(getUserErrorMessage('unknown', 'Fallback'), 'Fallback');
});

test('firestore.rules.spec.ts defines all 12 Dirty Dozen denial cases', () => {
  assert.equal(dirtyDozenCases.length, 12);
  for (const item of dirtyDozenCases) {
    assert.equal(item.expected, 'PERMISSION_DENIED');
    assert.ok(item.path.length > 0);
  }
});
