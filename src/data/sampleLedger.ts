import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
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
  const selfName = clampText(user.displayName || 'You', MAX_NAME_LENGTH) || 'You';
  const selfEmail = clampText(user.email || '', MAX_EMAIL_LENGTH);
  const now = new Date();
  const friendById = new Map(SAMPLE_FRIENDS.map((f) => [f.id, f]));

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

  // Batch 1: Parent groups must exist before members and linked transactions.
  // Check existence first so re-running never attempts to overwrite immutable createdAt.
  try {
    const groupChecks = await Promise.all(
      SAMPLE_GROUPS.map((g) => getDoc(doc(db, 'users', uid, 'groups', g.id)))
    );
    const batch1 = writeBatch(db);
    let batch1Writes = 0;
    SAMPLE_GROUPS.forEach((g, idx) => {
      if (groupChecks[idx].exists()) return;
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
      batch1Writes += 1;
    });
    if (batch1Writes > 0) {
      await batch1.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/groups`);
  }

  // Batch 2: Friends, members, budgets, and reconciled transactions (create-only).
  try {
    const memberTargets: Array<{ groupId: string; memberId: string; name: string; email: string; isSelf: boolean }> = [];
    for (const g of SAMPLE_GROUPS) {
      memberTargets.push({ groupId: g.id, memberId: 'self', name: selfName, email: selfEmail, isSelf: true });
      for (const memberId of g.memberIds) {
        const friend = friendById.get(memberId);
        if (!friend) continue;
        memberTargets.push({
          groupId: g.id,
          memberId: friend.id,
          name: friend.name,
          email: friend.email,
          isSelf: false,
        });
      }
    }

    const [friendChecks, memberChecks, budgetChecks, txChecks] = await Promise.all([
      Promise.all(SAMPLE_FRIENDS.map((f) => getDoc(doc(db, 'users', uid, 'friends', f.id)))),
      Promise.all(
        memberTargets.map((m) => getDoc(doc(db, 'users', uid, 'groups', m.groupId, 'members', m.memberId)))
      ),
      Promise.all(
        SAMPLE_BUDGETS.map((b) =>
          getDoc(doc(db, 'users', uid, 'budgets', `budget_${b.category.toLowerCase()}`))
        )
      ),
      Promise.all(entries.map(([id]) => getDoc(doc(db, 'users', uid, 'transactions', id)))),
    ]);

    const batch2 = writeBatch(db);
    let batch2Writes = 0;

    SAMPLE_FRIENDS.forEach((f, idx) => {
      if (friendChecks[idx].exists()) return;
      batch2.set(doc(db, 'users', uid, 'friends', f.id), {
        ownerId: uid,
        name: f.name,
        email: f.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2Writes += 1;
    });

    memberTargets.forEach((m, idx) => {
      if (memberChecks[idx].exists()) return;
      batch2.set(doc(db, 'users', uid, 'groups', m.groupId, 'members', m.memberId), {
        ownerId: uid,
        groupId: m.groupId,
        name: m.name,
        email: m.email,
        isSelf: m.isSelf,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2Writes += 1;
    });

    SAMPLE_BUDGETS.forEach((b, idx) => {
      if (budgetChecks[idx].exists()) return;
      batch2.set(doc(db, 'users', uid, 'budgets', `budget_${b.category.toLowerCase()}`), {
        ownerId: uid,
        category: b.category,
        monthlyLimit: b.limit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2Writes += 1;
    });

    entries.forEach(([id, input], idx) => {
      if (txChecks[idx].exists()) return;
      batch2.set(doc(db, 'users', uid, 'transactions', id), buildTransactionPayload(uid, input, true));
      batch2Writes += 1;
    });

    if (batch2Writes > 0) {
      await batch2.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/transactions`);
  }
}
