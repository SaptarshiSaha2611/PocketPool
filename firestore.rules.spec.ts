/**
 * Declarative security test specification listing all "Dirty Dozen" adversarial payloads
 * against PocketPool (Tallybook) Firestore security rules.
 *
 * NOTE: This file is a spec (not executed by `npm test`) because running live rule
 * assertions with `@firebase/rules-unit-testing` requires Java and the Firebase Emulator.
 */
export const dirtyDozenCases = [
  {
    id: 1,
    name: 'Cross-Tenant Read/Write',
    actor: 'userB',
    path: 'users/userA/transactions/tx1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    actor: 'userA_unverified',
    path: 'users/userA/transactions/tx2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    actor: 'userA',
    path: 'users/userA/transactions/tx3',
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Create',
    actor: 'userA',
    path: 'users/userA/budgets/b1',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Update Injection',
    actor: 'userA',
    path: 'users/userA/transactions/tx1',
    payload: { verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable Field Mutation',
    actor: 'userA',
    path: 'users/userA/transactions/tx1',
    payload: { ownerId: 'userOther' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Forged Timestamp',
    actor: 'userA',
    path: 'users/userA/groups/g1',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Negative or Overflow Amount',
    actor: 'userA',
    path: 'users/userA/transactions/tx8',
    payload: { amount: 100, personalShare: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Array Bombing',
    actor: 'userA',
    path: 'users/userA/transactions/tx9',
    payload: { splitsCount: 25 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on Update',
    actor: 'userA',
    path: 'users/userA/budgets/b1',
    payload: { monthlyLimit: 'unlimited' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned Group Member',
    actor: 'userA',
    path: 'users/userA/groups/missingGroup/members/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID Poisoning',
    actor: 'userA',
    path: 'users/userA/friends/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];
