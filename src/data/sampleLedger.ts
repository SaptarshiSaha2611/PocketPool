import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { MAX_EMAIL_LENGTH, MAX_NAME_LENGTH } from '../lib/constants';
import { clampText, distributeEqualSplits } from '../lib/validation';
import {
  buildTransactionPayload,
  type TransactionInput,
} from '../lib/firestore/transactions';
import type { ExpenseCategory } from '../types';

/** Formats YYYY-MM for a calendar month offset relative to `base`. */
export function monthKeyOffset(monthsAgo: number, base: Date = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth() - monthsAgo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Returns a YYYY-MM-DD date within `monthsAgo` months of `base`, clamped to today
 * for the current month and day 28 for prior months so every month is valid.
 */
export function sampleDateInMonth(monthsAgo: number, day: number, base: Date = new Date()): string {
  const maxDay = monthsAgo === 0 ? Math.max(1, base.getDate()) : 28;
  const clamped = Math.min(Math.max(1, day), maxDay);
  return `${monthKeyOffset(monthsAgo, base)}-${String(clamped).padStart(2, '0')}`;
}

const SAMPLE_FRIENDS = [
  { id: 'frd_maya', name: 'Maya Patel', email: 'maya.patel@example.com' },
  { id: 'frd_lucas', name: 'Lucas Chen', email: 'lucas.chen@example.com' },
  { id: 'frd_hannah', name: 'Hannah Brooks', email: 'hannah.b@example.com' },
];

const SAMPLE_GROUPS = [
  {
    id: 'grp_apartment',
    name: 'Maple Street Apt',
    category: 'Home',
    description: 'Shared rent, utilities, and household groceries.',
    memberIds: ['frd_maya'],
  },
  {
    id: 'grp_tahoe',
    name: 'Lake Tahoe Weekend',
    category: 'Trip',
    description: 'Cabin booking, fuel, groceries, and dinner split.',
    memberIds: ['frd_maya', 'frd_lucas', 'frd_hannah'],
  },
] as const;

const SAMPLE_BUDGETS: Array<{ category: ExpenseCategory; limit: number }> = [
  { category: 'Housing', limit: 1500 },
  { category: 'Groceries', limit: 450 },
  { category: 'Dining', limit: 350 },
  { category: 'Travel', limit: 500 },
  { category: 'Utilities', limit: 180 },
];

function makeSampleTx(
  selfName: string,
  overrides: Partial<TransactionInput> & Pick<TransactionInput, 'type' | 'title' | 'amount' | 'category' | 'date'>
): TransactionInput {
  const personalShare = overrides.personalShare ?? (overrides.type === 'expense' ? overrides.amount : 0);
  return {
    personalShare,
    notes: '',
    isShared: false,
    groupId: '',
    groupName: '',
    paidByMemberId: 'self',
    paidByMemberName: selfName,
    splitMethod: 'none',
    splits: [],
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementDirection: 'none',
    ...overrides,
  };
}

/**
 * Explicitly user-triggered sample data loader demonstrating how personal budgets,
 * cash flow, shared group splits, and settlements reconcile in one ledger.
 */
export async function loadSampleLedger(user: User): Promise<void> {
  const uid = user.uid;
  const selfName = clampText(user.displayName || 'You', MAX_NAME_LENGTH);
  const selfEmail = clampText(user.email || '', MAX_EMAIL_LENGTH);
  const path = `users/${uid}`;
  const now = new Date();
  const friendById = new Map(SAMPLE_FRIENDS.map((f) => [f.id, f]));

  try {
    // Batch 1: Parent groups must exist before members and linked transactions
    const batch1 = writeBatch(db);
    for (const g of SAMPLE_GROUPS) {
      batch1.set(doc(db, 'users', uid, 'groups', g.id), {
        ownerId: uid,
        name: g.name,
        category: g.category,
        description: g.description,
        defaultSplit: 'equal',
        simplifyDebts: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    // Batch 2: Friends, members, budgets, and reconciled transactions
    const batch2 = writeBatch(db);

    for (const f of SAMPLE_FRIENDS) {
      batch2.set(doc(db, 'users', uid, 'friends', f.id), {
        ownerId: uid,
        name: f.name,
        email: f.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const g of SAMPLE_GROUPS) {
      batch2.set(doc(db, 'users', uid, 'groups', g.id, 'members', 'self'), {
        ownerId: uid,
        groupId: g.id,
        name: selfName,
        email: selfEmail,
        isSelf: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      for (const memberId of g.memberIds) {
        const friend = friendById.get(memberId);
        if (!friend) continue;
        batch2.set(doc(db, 'users', uid, 'groups', g.id, 'members', friend.id), {
          ownerId: uid,
          groupId: g.id,
          name: friend.name,
          email: friend.email,
          isSelf: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const b of SAMPLE_BUDGETS) {
      batch2.set(doc(db, 'users', uid, 'budgets', `budget_${b.category.toLowerCase()}`), {
        ownerId: uid,
        category: b.category,
        monthlyLimit: b.limit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const aptParticipants = [
      { memberId: 'self', memberName: selfName, isSelf: true },
      { memberId: 'frd_maya', memberName: 'Maya Patel', isSelf: false },
    ];
    const tahoeParticipants = [
      ...aptParticipants,
      { memberId: 'frd_lucas', memberName: 'Lucas Chen', isSelf: false },
      { memberId: 'frd_hannah', memberName: 'Hannah Brooks', isSelf: false },
    ];

    const entries: Array<[string, TransactionInput]> = [
      ['tx_salary_cur', makeSampleTx(selfName, {
        type: 'income', title: 'Monthly salary deposit', amount: 6200,
        category: 'Salary', date: sampleDateInMonth(0, 1, now), notes: 'Direct deposit after taxes',
      })],
      ['tx_salary_prev1', makeSampleTx(selfName, {
        type: 'income', title: 'Monthly salary deposit', amount: 6200,
        category: 'Salary', date: sampleDateInMonth(1, 1, now),
      })],
      ['tx_rent_prev1', makeSampleTx(selfName, {
        type: 'expense', title: 'Monthly apartment rent', amount: 2600, personalShare: 1300,
        category: 'Housing', date: sampleDateInMonth(1, 2, now), notes: 'Split evenly with Maya',
        isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
        splitMethod: 'equal', splits: distributeEqualSplits(2600, aptParticipants),
      })],
      ['tx_settle_prev1', makeSampleTx(selfName, {
        type: 'settlement', title: 'Maya settled rent share', amount: 1300,
        category: 'Settlement', date: sampleDateInMonth(1, 4, now), notes: 'Bank transfer',
        isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
        paidByMemberId: 'frd_maya', paidByMemberName: 'Maya Patel',
        settlementCounterpartyId: 'frd_maya', settlementCounterpartyName: 'Maya Patel',
        settlementDirection: 'received_from_them',
      })],
      ['tx_rent_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Monthly apartment rent', amount: 2600, personalShare: 1300,
        category: 'Housing', date: sampleDateInMonth(0, 2, now), notes: 'Split 50/50 with Maya',
        isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
        splitMethod: 'equal', splits: distributeEqualSplits(2600, aptParticipants),
      })],
      ['tx_electric_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Electricity & fiber internet', amount: 168, personalShare: 84,
        category: 'Utilities', date: sampleDateInMonth(0, 6, now), notes: 'Maya paid the utility bill',
        isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
        paidByMemberId: 'frd_maya', paidByMemberName: 'Maya Patel',
        splitMethod: 'equal', splits: distributeEqualSplits(168, aptParticipants),
      })],
      ['tx_groceries_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Trader Joe’s weekly groceries', amount: 184.6,
        category: 'Groceries', date: sampleDateInMonth(0, 9, now), notes: 'Personal groceries & pantry stock',
      })],
      ['tx_cabin_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Lakefront cabin booking', amount: 960, personalShare: 240,
        category: 'Travel', date: sampleDateInMonth(0, 12, now), notes: '2 nights split across 4 friends',
        isShared: true, groupId: 'grp_tahoe', groupName: 'Lake Tahoe Weekend',
        splitMethod: 'equal', splits: distributeEqualSplits(960, tahoeParticipants),
      })],
      ['tx_dinner_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Group dinner at Alder & Pine', amount: 264, personalShare: 66,
        category: 'Dining', date: sampleDateInMonth(0, 14, now), notes: 'Lucas covered the check',
        isShared: true, groupId: 'grp_tahoe', groupName: 'Lake Tahoe Weekend',
        paidByMemberId: 'frd_lucas', paidByMemberName: 'Lucas Chen',
        splitMethod: 'equal', splits: distributeEqualSplits(264, tahoeParticipants),
      })],
      ['tx_coffee_cur', makeSampleTx(selfName, {
        type: 'expense', title: 'Morning espresso & lunch', amount: 42.5,
        category: 'Dining', date: sampleDateInMonth(0, 16, now),
      })],
      ['tx_prev2_salary', makeSampleTx(selfName, {
        type: 'income', title: 'Monthly salary deposit', amount: 5900,
        category: 'Salary', date: sampleDateInMonth(2, 1, now),
      })],
      ['tx_prev2_spend', makeSampleTx(selfName, {
        type: 'expense', title: 'Rent, groceries & transit', amount: 2180,
        category: 'Housing', date: sampleDateInMonth(2, 10, now),
      })],
    ];

    for (const [id, input] of entries) {
      batch2.set(doc(db, 'users', uid, 'transactions', id), buildTransactionPayload(uid, input, true));
    }

    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
