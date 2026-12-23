import {
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  BudgetRecord,
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  ExpenseCategory,
  GroupCategory,
  GroupMemberRecord,
  GroupRecord,
  JointAccountEntryType,
  JointAccountMemberRecord,
  JointEntryCategory,
  RecurringFrequency,
  RecurringRuleRecord,
  RecurringTargetType,
  SettlementDirection,
  SplitEntry,
  SplitMethod,
  TransactionCategory,
  TransactionRecord,
  TransactionType,
} from '../types';
import {
  advanceRecurringDate,
  clampText,
  distributeEqualSplits,
  makeSafeCategorySlug,
  makeSafeId,
  MAX_AMOUNT,
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
  roundMoney,
} from './validation';

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = clampText(user.displayName || user.email?.split('@')[0] || 'User', MAX_NAME_LENGTH);
    const email = clampText(user.email || `${user.uid}@local`, MAX_EMAIL_LENGTH);
    const photoURL = clampText(user.photoURL || '', 500);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (
        existing.displayName !== displayName ||
        existing.email !== email ||
        existing.photoURL !== photoURL
      ) {
        await updateDoc(ref, {
          displayName,
          email,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences');
    const prefSnap = await getDoc(prefRef);
    if (!prefSnap.exists()) {
      await setDoc(prefRef, {
        ownerId: user.uid,
        currency: 'USD',
        monthlyIncomeGoal: 6000,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveUserSettings(
  userId: string,
  updates: { currency: CurrencyCode; monthlyIncomeGoal: number }
): Promise<void> {
  const path = `users/${userId}/settings/preferences`;
  try {
    const ref = doc(db, 'users', userId, 'settings', 'preferences');
    const snap = await getDoc(ref);
    const safeGoal = Math.min(MAX_AMOUNT, Math.max(0, roundMoney(updates.monthlyIncomeGoal)));
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        currency: updates.currency,
        monthlyIncomeGoal: safeGoal,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        currency: updates.currency,
        monthlyIncomeGoal: safeGoal,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface TransactionInput {
  type: TransactionType;
  title: string;
  amount: number;
  personalShare: number;
  category: TransactionCategory;
  date: string;
  notes: string;
  isShared: boolean;
  groupId: string;
  groupName: string;
  paidByMemberId: string;
  paidByMemberName: string;
  paidByMemberEmail?: string;
  splitMethod: SplitMethod;
  splits: SplitEntry[];
  settlementCounterpartyId: string;
  settlementCounterpartyName: string;
  settlementCounterpartyEmail?: string;
  settlementDirection: SettlementDirection;
}

function buildTransactionPayload(userId: string, input: TransactionInput, isCreate: boolean) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const safePersonalShare = Math.min(
    safeAmount,
    Math.max(0, roundMoney(input.type === 'expense' ? input.personalShare : 0))
  );
  const safeSplits = input.splits.slice(0, 12).map((s) => ({
    memberId: s.memberId,
    memberName: clampText(s.memberName, MAX_NAME_LENGTH) || 'Member',
    amount: Math.min(MAX_AMOUNT, Math.max(0, roundMoney(s.amount))),
    isSelf: Boolean(s.isSelf),
  }));

  const base = {
    type: input.type,
    title: clampText(input.title, MAX_TITLE_LENGTH) || 'Untitled',
    amount: safeAmount,
    personalShare: safePersonalShare,
    category: input.category,
    date: input.date,
    notes: clampText(input.notes, MAX_NOTES_LENGTH),
    isShared: Boolean(input.isShared),
    groupId: input.groupId || '',
    groupName: clampText(input.groupName, MAX_NAME_LENGTH),
    paidByMemberId: input.paidByMemberId || 'self',
    paidByMemberName: clampText(input.paidByMemberName, MAX_NAME_LENGTH) || 'You',
    splitMethod: input.splitMethod,
    splits: safeSplits,
    settlementCounterpartyId: input.settlementCounterpartyId || '',
    settlementCounterpartyName: clampText(input.settlementCounterpartyName, MAX_NAME_LENGTH),
    settlementDirection: input.settlementDirection,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      ownerId: userId,
      ...base,
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export async function createTransaction(userId: string, input: TransactionInput): Promise<string> {
  const id = makeSafeId('tx');
  const path = `users/${userId}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'transactions', id), buildTransactionPayload(userId, input, true));
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  userId: string,
  txId: string,
  input: TransactionInput
): Promise<void> {
  const path = `users/${userId}/transactions/${txId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'transactions', txId), buildTransactionPayload(userId, input, false));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(userId: string, txId: string): Promise<void> {
  const path = `users/${userId}/transactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'transactions', txId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertBudget(
  userId: string,
  category: ExpenseCategory,
  monthlyLimit: number,
  existingBudget?: BudgetRecord
): Promise<void> {
  const safeLimit = Math.min(MAX_AMOUNT, Math.max(1, roundMoney(monthlyLimit)));
  const cleanCategory = clampText(category, MAX_CATEGORY_LENGTH) || 'Other';
  const id = existingBudget ? existingBudget.id : `budget_${makeSafeCategorySlug(cleanCategory)}`;
  const path = `users/${userId}/budgets/${id}`;
  try {
    if (existingBudget) {
      await updateDoc(doc(db, 'users', userId, 'budgets', id), {
        category: cleanCategory,
        monthlyLimit: safeLimit,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', userId, 'budgets', id), {
        ownerId: userId,
        category: cleanCategory,
        monthlyLimit: safeLimit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBudget(userId: string, budgetId: string): Promise<void> {
  const path = `users/${userId}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'budgets', budgetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createGroupWithMembers(
  userId: string,
  selfName: string,
  selfEmail: string,
  input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }
): Promise<string> {
  const groupId = makeSafeId('grp');
  const groupPath = `users/${userId}/groups/${groupId}`;
  try {
    // Commit parent group first so Master Gate exists() passes for members subcollection
    await setDoc(doc(db, 'users', userId, 'groups', groupId), {
      ownerId: userId,
      name: clampText(input.name, MAX_NAME_LENGTH) || 'Shared Group',
      category: input.category,
      description: clampText(input.description, MAX_DESCRIPTION_LENGTH),
      defaultSplit: input.defaultSplit,
      simplifyDebts: input.simplifyDebts,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    const selfMemberRef = doc(db, 'users', userId, 'groups', groupId, 'members', 'self');
    batch.set(selfMemberRef, {
      ownerId: userId,
      groupId,
      name: clampText(selfName, MAX_NAME_LENGTH) || 'You',
      email: clampText(selfEmail, MAX_EMAIL_LENGTH),
      isSelf: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const m of input.members) {
      const cleanName = clampText(m.name, MAX_NAME_LENGTH);
      if (!cleanName) continue;
      const mId = makeSafeId('mem');
      batch.set(doc(db, 'users', userId, 'groups', groupId, 'members', mId), {
        ownerId: userId,
        groupId,
        name: cleanName,
        email: clampText(m.email, MAX_EMAIL_LENGTH),
        isSelf: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return groupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, groupPath);
  }
}

export async function deleteGroup(userId: string, groupId: string, memberIds: string[]): Promise<void> {
  const path = `users/${userId}/groups/${groupId}`;
  try {
    const batch = writeBatch(db);
    for (const mId of memberIds) {
      batch.delete(doc(db, 'users', userId, 'groups', groupId, 'members', mId));
    }
    batch.delete(doc(db, 'users', userId, 'groups', groupId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addGroupMember(
  userId: string,
  groupId: string,
  name: string,
  email: string
): Promise<string> {
  const memberId = makeSafeId('mem');
  const path = `users/${userId}/groups/${groupId}/members/${memberId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'groups', groupId, 'members', memberId), {
      ownerId: userId,
      groupId,
      name: clampText(name, MAX_NAME_LENGTH) || 'Member',
      email: clampText(email, MAX_EMAIL_LENGTH),
      isSelf: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return memberId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeGroupMember(
  userId: string,
  groupId: string,
  memberId: string
): Promise<void> {
  const path = `users/${userId}/groups/${groupId}/members/${memberId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'groups', groupId, 'members', memberId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createFriend(userId: string, name: string, email: string): Promise<string> {
  const friendId = makeSafeId('frd');
  const path = `users/${userId}/friends/${friendId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'friends', friendId), {
      ownerId: userId,
      name: clampText(name, MAX_NAME_LENGTH) || 'Friend',
      email: clampText(email, MAX_EMAIL_LENGTH),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return friendId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteFriend(userId: string, friendId: string): Promise<void> {
  const path = `users/${userId}/friends/${friendId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'friends', friendId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Multi-User Email-Shared Groups (/sharedGroups) ---

export function normalizeEmail(email: string): string {
  return clampText(email, MAX_EMAIL_LENGTH).toLowerCase();
}

export async function createSharedGroupWithMembers(
  user: User,
  input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }
): Promise<string> {
  const groupId = makeSafeId('sgrp');
  const creatorEmail = normalizeEmail(user.email || '');
  const creatorName = clampText(user.displayName || creatorEmail.split('@')[0] || 'You', MAX_NAME_LENGTH);
  const path = `sharedGroups/${groupId}`;

  const memberEmailsSet = new Set<string>([creatorEmail]);
  for (const m of input.members) {
    const cleanEmail = normalizeEmail(m.email);
    if (cleanEmail && cleanEmail.includes('@')) {
      memberEmailsSet.add(cleanEmail);
    }
  }
  const memberEmails = Array.from(memberEmailsSet).slice(0, 12);

  try {
    // Commit parent shared group first so Master Gate exists() passes
    await setDoc(doc(db, 'sharedGroups', groupId), {
      createdByUid: user.uid,
      name: clampText(input.name, MAX_NAME_LENGTH) || 'Shared Group',
      category: input.category,
      description: clampText(input.description, MAX_DESCRIPTION_LENGTH),
      defaultSplit: input.defaultSplit,
      simplifyDebts: input.simplifyDebts,
      memberEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    const creatorMemberId = makeSafeId('smem');
    batch.set(doc(db, 'sharedGroups', groupId, 'members', creatorMemberId), {
      groupId,
      name: creatorName,
      email: creatorEmail,
      uid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const m of input.members) {
      const cleanName = clampText(m.name, MAX_NAME_LENGTH);
      const cleanEmail = normalizeEmail(m.email);
      if (!cleanName || cleanEmail === creatorEmail) continue;
      const mId = makeSafeId('smem');
      batch.set(doc(db, 'sharedGroups', groupId, 'members', mId), {
        groupId,
        name: cleanName,
        email: cleanEmail,
        uid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return groupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function addSharedGroupMember(
  groupId: string,
  name: string,
  email: string,
  currentMemberEmails: string[]
): Promise<string> {
  const memberId = makeSafeId('smem');
  const cleanEmail = normalizeEmail(email);
  const path = `sharedGroups/${groupId}/members/${memberId}`;
  try {
    if (cleanEmail && cleanEmail.includes('@') && !currentMemberEmails.includes(cleanEmail)) {
      if (currentMemberEmails.length >= 12) {
        throw new Error('A shared group can include at most 12 invited email addresses.');
      }
      await updateDoc(doc(db, 'sharedGroups', groupId), {
        memberEmails: arrayUnion(cleanEmail),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(db, 'sharedGroups', groupId, 'members', memberId), {
      groupId,
      name: clampText(name, MAX_NAME_LENGTH) || 'Member',
      email: cleanEmail,
      uid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return memberId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeSharedGroupMember(
  groupId: string,
  member: GroupMemberRecord,
  creatorEmailToKeep: string
): Promise<void> {
  const path = `sharedGroups/${groupId}/members/${member.id}`;
  try {
    await deleteDoc(doc(db, 'sharedGroups', groupId, 'members', member.id));
    const cleanEmail = normalizeEmail(member.email);
    if (cleanEmail && cleanEmail !== normalizeEmail(creatorEmailToKeep)) {
      await updateDoc(doc(db, 'sharedGroups', groupId), {
        memberEmails: arrayRemove(cleanEmail),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteSharedGroup(
  groupId: string,
  memberIds: string[],
  expenseIds: string[]
): Promise<void> {
  const path = `sharedGroups/${groupId}`;
  try {
    const batch = writeBatch(db);
    for (const mId of memberIds) {
      batch.delete(doc(db, 'sharedGroups', groupId, 'members', mId));
    }
    for (const eId of expenseIds) {
      batch.delete(doc(db, 'sharedGroups', groupId, 'expenses', eId));
    }
    batch.delete(doc(db, 'sharedGroups', groupId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function buildSharedExpensePayload(
  user: User,
  input: TransactionInput,
  isCreate: boolean
) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const creatorEmail = normalizeEmail(user.email || '');

  const paidByEmail = normalizeEmail(
    input.paidByMemberEmail || (input.paidByMemberId === 'self' ? creatorEmail : '')
  );

  const safeSplits =
    input.type === 'expense'
      ? input.splits.slice(0, 12).map((s) => ({
          memberId: s.isSelf ? user.uid : s.memberId,
          memberName: clampText(s.memberName, MAX_NAME_LENGTH) || 'Member',
          memberEmail: normalizeEmail(s.memberEmail || (s.isSelf ? creatorEmail : '')),
          amount: Math.min(MAX_AMOUNT, Math.max(0, roundMoney(s.amount))),
        }))
      : [];

  let settlementToMemberId = '';
  let settlementToMemberName = '';
  let settlementToMemberEmail = '';

  if (input.type === 'settlement') {
    if (input.settlementDirection === 'received_from_them') {
      // Counterparty paid me
      settlementToMemberId = user.uid;
      settlementToMemberName = clampText(user.displayName || creatorEmail.split('@')[0] || 'Member', MAX_NAME_LENGTH);
      settlementToMemberEmail = creatorEmail;
    } else {
      // I paid counterparty
      settlementToMemberId = input.settlementCounterpartyId || 'member';
      settlementToMemberName = clampText(input.settlementCounterpartyName, MAX_NAME_LENGTH) || 'Member';
      settlementToMemberEmail = normalizeEmail(input.settlementCounterpartyEmail || '');
    }
  }

  const base = {
    groupName: clampText(input.groupName, MAX_NAME_LENGTH) || 'Shared Group',
    type: input.type === 'settlement' ? 'settlement' : 'expense',
    title: clampText(input.title, MAX_TITLE_LENGTH) || 'Untitled',
    amount: safeAmount,
    category: input.type === 'settlement' ? 'Settlement' : input.category,
    date: input.date,
    notes: clampText(input.notes, MAX_NOTES_LENGTH),
    paidByMemberId: input.paidByMemberId === 'self' ? user.uid : input.paidByMemberId,
    paidByMemberName: clampText(input.paidByMemberName, MAX_NAME_LENGTH) || 'Member',
    paidByMemberEmail: paidByEmail,
    splitMethod: input.type === 'settlement' ? 'none' : input.splitMethod,
    splits: safeSplits,
    settlementToMemberId,
    settlementToMemberName,
    settlementToMemberEmail,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      groupId: input.groupId,
      createdByUid: user.uid,
      createdByEmail: creatorEmail,
      ...base,
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export async function createSharedExpense(user: User, input: TransactionInput): Promise<string> {
  const expenseId = makeSafeId('sexp');
  const path = `sharedGroups/${input.groupId}/expenses/${expenseId}`;
  try {
    await setDoc(
      doc(db, 'sharedGroups', input.groupId, 'expenses', expenseId),
      buildSharedExpensePayload(user, input, true)
    );
    return expenseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSharedExpense(
  user: User,
  groupId: string,
  expenseId: string,
  input: TransactionInput
): Promise<void> {
  const path = `sharedGroups/${groupId}/expenses/${expenseId}`;
  try {
    await updateDoc(
      doc(db, 'sharedGroups', groupId, 'expenses', expenseId),
      buildSharedExpensePayload(user, input, false)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSharedExpense(groupId: string, expenseId: string): Promise<void> {
  const path = `sharedGroups/${groupId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'sharedGroups', groupId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncMemberUidIfNeeded(
  groupId: string,
  member: GroupMemberRecord,
  user: User
): Promise<void> {
  const path = `sharedGroups/${groupId}/members/${member.id}`;
  try {
    await updateDoc(doc(db, 'sharedGroups', groupId, 'members', member.id), {
      uid: user.uid,
      name: clampText(user.displayName || member.name, MAX_NAME_LENGTH),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Upgrades a legacy single-owner group into a collaborative /sharedGroups group
 * so all invited email members immediately get live shared access.
 */
export async function migrateLegacyGroupToShared(
  user: User,
  legacyGroup: GroupRecord,
  legacyMembers: GroupMemberRecord[],
  legacyTransactions: TransactionRecord[]
): Promise<string> {
  const creatorEmail = normalizeEmail(user.email || '');
  const newGroupId = await createSharedGroupWithMembers(user, {
    name: legacyGroup.name,
    category: legacyGroup.category,
    description: legacyGroup.description,
    defaultSplit: legacyGroup.defaultSplit,
    simplifyDebts: legacyGroup.simplifyDebts,
    members: legacyMembers
      .filter((m) => !m.isSelf)
      .map((m) => ({ name: m.name, email: normalizeEmail(m.email) })),
  });

  const emailByMemberId = new Map<string, string>();
  const nameByMemberId = new Map<string, string>();
  for (const m of legacyMembers) {
    const mail = m.isSelf ? creatorEmail : normalizeEmail(m.email);
    emailByMemberId.set(m.isSelf ? 'self' : m.id, mail);
    nameByMemberId.set(m.isSelf ? 'self' : m.id, m.name);
  }

  for (const tx of legacyTransactions) {
    if (tx.groupId !== legacyGroup.id) continue;
    if (tx.type === 'income') continue;
    const paidEmail = emailByMemberId.get(tx.paidByMemberId) || '';
    const counterEmail = emailByMemberId.get(tx.settlementCounterpartyId) || '';
    await createSharedExpense(user, {
      type: tx.type,
      title: tx.title,
      amount: tx.amount,
      personalShare: tx.personalShare,
      category: tx.category,
      date: tx.date,
      notes: tx.notes,
      isShared: true,
      groupId: newGroupId,
      groupName: legacyGroup.name,
      paidByMemberId: tx.paidByMemberId,
      paidByMemberName: nameByMemberId.get(tx.paidByMemberId) || tx.paidByMemberName,
      paidByMemberEmail: paidEmail,
      splitMethod: tx.splitMethod,
      splits: tx.splits.map((s) => ({
        ...s,
        memberEmail: emailByMemberId.get(s.isSelf ? 'self' : s.memberId) || '',
      })),
      settlementCounterpartyId: tx.settlementCounterpartyId,
      settlementCounterpartyName: tx.settlementCounterpartyName,
      settlementCounterpartyEmail: counterEmail,
      settlementDirection: tx.settlementDirection,
    });
  }

  // Delete legacy records now that collaborative copies exist
  const batch = writeBatch(db);
  for (const tx of legacyTransactions) {
    if (tx.groupId === legacyGroup.id) {
      batch.delete(doc(db, 'users', user.uid, 'transactions', tx.id));
    }
  }
  for (const m of legacyMembers) {
    batch.delete(doc(db, 'users', user.uid, 'groups', legacyGroup.id, 'members', m.id));
  }
  batch.delete(doc(db, 'users', user.uid, 'groups', legacyGroup.id));
  await batch.commit();

  return newGroupId;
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
  const ym = (monthsAgo: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const dateInMonth = (monthsAgo: number, day: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, Math.min(day, now.getDate() > 2 && monthsAgo === 0 ? Math.min(day, now.getDate()) : 28));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  try {
    // Batch 1: Parent groups (must exist before members & linked transactions)
    const batch1 = writeBatch(db);
    batch1.set(doc(db, 'users', uid, 'groups', 'grp_apartment'), {
      ownerId: uid,
      name: 'Maple Street Apt',
      category: 'Home',
      description: 'Shared rent, utilities, and household groceries.',
      defaultSplit: 'equal',
      simplifyDebts: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch1.set(doc(db, 'users', uid, 'groups', 'grp_tahoe'), {
      ownerId: uid,
      name: 'Lake Tahoe Weekend',
      category: 'Trip',
      description: 'Cabin booking, fuel, groceries, and dinner split.',
      defaultSplit: 'equal',
      simplifyDebts: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch1.commit();

    // Batch 2: Members, friends, budgets, and reconciled transactions
    const batch2 = writeBatch(db);

    // Friends
    batch2.set(doc(db, 'users', uid, 'friends', 'frd_maya'), {
      ownerId: uid,
      name: 'Maya Patel',
      email: 'maya.patel@example.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'friends', 'frd_lucas'), {
      ownerId: uid,
      name: 'Lucas Chen',
      email: 'lucas.chen@example.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'friends', 'frd_hannah'), {
      ownerId: uid,
      name: 'Hannah Brooks',
      email: 'hannah.b@example.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Apartment members
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_apartment', 'members', 'self'), {
      ownerId: uid, groupId: 'grp_apartment', name: selfName, email: selfEmail, isSelf: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_apartment', 'members', 'frd_maya'), {
      ownerId: uid, groupId: 'grp_apartment', name: 'Maya Patel', email: 'maya.patel@example.com', isSelf: false,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });

    // Tahoe members
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_tahoe', 'members', 'self'), {
      ownerId: uid, groupId: 'grp_tahoe', name: selfName, email: selfEmail, isSelf: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_tahoe', 'members', 'frd_maya'), {
      ownerId: uid, groupId: 'grp_tahoe', name: 'Maya Patel', email: 'maya.patel@example.com', isSelf: false,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_tahoe', 'members', 'frd_lucas'), {
      ownerId: uid, groupId: 'grp_tahoe', name: 'Lucas Chen', email: 'lucas.chen@example.com', isSelf: false,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'users', uid, 'groups', 'grp_tahoe', 'members', 'frd_hannah'), {
      ownerId: uid, groupId: 'grp_tahoe', name: 'Hannah Brooks', email: 'hannah.b@example.com', isSelf: false,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });

    // Budgets
    const sampleBudgets: Array<{ category: ExpenseCategory; limit: number }> = [
      { category: 'Housing', limit: 1500 },
      { category: 'Groceries', limit: 450 },
      { category: 'Dining', limit: 350 },
      { category: 'Travel', limit: 500 },
      { category: 'Utilities', limit: 180 },
    ];
    for (const b of sampleBudgets) {
      batch2.set(doc(db, 'users', uid, 'budgets', `budget_${b.category.toLowerCase()}`), {
        ownerId: uid,
        category: b.category,
        monthlyLimit: b.limit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Transactions across current & past 2 months
    const tahoeParticipants = [
      { memberId: 'self', memberName: selfName, isSelf: true },
      { memberId: 'frd_maya', memberName: 'Maya Patel', isSelf: false },
      { memberId: 'frd_lucas', memberName: 'Lucas Chen', isSelf: false },
      { memberId: 'frd_hannah', memberName: 'Hannah Brooks', isSelf: false },
    ];
    const aptParticipants = [
      { memberId: 'self', memberName: selfName, isSelf: true },
      { memberId: 'frd_maya', memberName: 'Maya Patel', isSelf: false },
    ];

    const addSampleTx = (id: string, input: TransactionInput) => {
      batch2.set(doc(db, 'users', uid, 'transactions', id), buildTransactionPayload(uid, input, true));
    };

    // Current month income
    addSampleTx('tx_salary_cur', {
      type: 'income', title: 'Monthly salary deposit', amount: 6200, personalShare: 0,
      category: 'Salary', date: dateInMonth(0, 1), notes: 'Direct deposit after taxes',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });

    // Previous month income & spend for trend chart
    addSampleTx('tx_salary_prev1', {
      type: 'income', title: 'Monthly salary deposit', amount: 6200, personalShare: 0,
      category: 'Salary', date: `${ym(1)}-01`, notes: '',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });
    addSampleTx('tx_rent_prev1', {
      type: 'expense', title: 'Monthly apartment rent', amount: 2600, personalShare: 1300,
      category: 'Housing', date: `${ym(1)}-02`, notes: 'Split evenly with Maya',
      isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
      paidByMemberId: 'self', paidByMemberName: selfName, splitMethod: 'equal',
      splits: distributeEqualSplits(2600, aptParticipants),
      settlementCounterpartyId: '', settlementCounterpartyName: '', settlementDirection: 'none',
    });
    addSampleTx('tx_settle_prev1', {
      type: 'settlement', title: 'Maya settled rent share', amount: 1300, personalShare: 0,
      category: 'Settlement', date: `${ym(1)}-04`, notes: 'Bank transfer',
      isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
      paidByMemberId: 'frd_maya', paidByMemberName: 'Maya Patel', splitMethod: 'none', splits: [],
      settlementCounterpartyId: 'frd_maya', settlementCounterpartyName: 'Maya Patel',
      settlementDirection: 'received_from_them',
    });

    // Current month shared & personal expenses
    addSampleTx('tx_rent_cur', {
      type: 'expense', title: 'Monthly apartment rent', amount: 2600, personalShare: 1300,
      category: 'Housing', date: dateInMonth(0, 2), notes: 'Split 50/50 with Maya',
      isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
      paidByMemberId: 'self', paidByMemberName: selfName, splitMethod: 'equal',
      splits: distributeEqualSplits(2600, aptParticipants),
      settlementCounterpartyId: '', settlementCounterpartyName: '', settlementDirection: 'none',
    });
    addSampleTx('tx_electric_cur', {
      type: 'expense', title: 'Electricity & fiber internet', amount: 168, personalShare: 84,
      category: 'Utilities', date: dateInMonth(0, 6), notes: 'Maya paid the utility bill',
      isShared: true, groupId: 'grp_apartment', groupName: 'Maple Street Apt',
      paidByMemberId: 'frd_maya', paidByMemberName: 'Maya Patel', splitMethod: 'equal',
      splits: distributeEqualSplits(168, aptParticipants),
      settlementCounterpartyId: '', settlementCounterpartyName: '', settlementDirection: 'none',
    });
    addSampleTx('tx_groceries_cur', {
      type: 'expense', title: 'Trader Joe’s weekly groceries', amount: 184.6, personalShare: 184.6,
      category: 'Groceries', date: dateInMonth(0, 9), notes: 'Personal groceries & pantry stock',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });
    addSampleTx('tx_cabin_cur', {
      type: 'expense', title: 'Lakefront cabin booking', amount: 960, personalShare: 240,
      category: 'Travel', date: dateInMonth(0, 12), notes: '2 nights split across 4 friends',
      isShared: true, groupId: 'grp_tahoe', groupName: 'Lake Tahoe Weekend',
      paidByMemberId: 'self', paidByMemberName: selfName, splitMethod: 'equal',
      splits: distributeEqualSplits(960, tahoeParticipants),
      settlementCounterpartyId: '', settlementCounterpartyName: '', settlementDirection: 'none',
    });
    addSampleTx('tx_dinner_cur', {
      type: 'expense', title: 'Group dinner at Alder & Pine', amount: 264, personalShare: 66,
      category: 'Dining', date: dateInMonth(0, 14), notes: 'Lucas covered the check',
      isShared: true, groupId: 'grp_tahoe', groupName: 'Lake Tahoe Weekend',
      paidByMemberId: 'frd_lucas', paidByMemberName: 'Lucas Chen', splitMethod: 'equal',
      splits: distributeEqualSplits(264, tahoeParticipants),
      settlementCounterpartyId: '', settlementCounterpartyName: '', settlementDirection: 'none',
    });
    addSampleTx('tx_coffee_cur', {
      type: 'expense', title: 'Morning espresso & lunch', amount: 42.5, personalShare: 42.5,
      category: 'Dining', date: dateInMonth(0, 16), notes: '',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });
    addSampleTx('tx_prev2_salary', {
      type: 'income', title: 'Monthly salary deposit', amount: 5900, personalShare: 0,
      category: 'Salary', date: `${ym(2)}-01`, notes: '',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });
    addSampleTx('tx_prev2_spend', {
      type: 'expense', title: 'Rent, groceries & transit', amount: 2180, personalShare: 2180,
      category: 'Housing', date: `${ym(2)}-10`, notes: '',
      isShared: false, groupId: '', groupName: '', paidByMemberId: 'self', paidByMemberName: selfName,
      splitMethod: 'none', splits: [], settlementCounterpartyId: '', settlementCounterpartyName: '',
      settlementDirection: 'none',
    });

    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Collaborative Joint Accounts (/jointAccounts) ---

export interface JointAccountEntryInput {
  accountId: string;
  accountName: string;
  type: JointAccountEntryType;
  title: string;
  amount: number;
  category: JointEntryCategory;
  date: string;
  notes: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
}

export async function createJointAccountWithMembers(
  user: User,
  input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }
): Promise<string> {
  const accountId = makeSafeId('jacc');
  const creatorEmail = normalizeEmail(user.email || '');
  const creatorName = clampText(user.displayName || creatorEmail.split('@')[0] || 'You', MAX_NAME_LENGTH);
  const path = `jointAccounts/${accountId}`;

  const memberEmailsSet = new Set<string>([creatorEmail]);
  for (const m of input.members) {
    const cleanEmail = normalizeEmail(m.email);
    if (cleanEmail && cleanEmail.includes('@')) {
      memberEmailsSet.add(cleanEmail);
    }
  }
  const memberEmails = Array.from(memberEmailsSet).slice(0, 12);
  const safeOpening = Math.min(MAX_AMOUNT, Math.max(0, roundMoney(input.openingBalance || 0)));

  try {
    // Commit parent joint account first so Master Gate exists() passes for subcollections
    await setDoc(doc(db, 'jointAccounts', accountId), {
      createdByUid: user.uid,
      name: clampText(input.name, MAX_NAME_LENGTH) || 'Joint Account',
      institution: clampText(input.institution, MAX_NAME_LENGTH),
      description: clampText(input.description, MAX_DESCRIPTION_LENGTH),
      openingBalance: safeOpening,
      memberEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    const creatorMemberId = makeSafeId('jmem');
    batch.set(doc(db, 'jointAccounts', accountId, 'members', creatorMemberId), {
      accountId,
      name: creatorName,
      email: creatorEmail,
      uid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const m of input.members) {
      const cleanName = clampText(m.name, MAX_NAME_LENGTH);
      const cleanEmail = normalizeEmail(m.email);
      if (!cleanName || cleanEmail === creatorEmail) continue;
      const mId = makeSafeId('jmem');
      batch.set(doc(db, 'jointAccounts', accountId, 'members', mId), {
        accountId,
        name: cleanName,
        email: cleanEmail,
        uid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return accountId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateJointAccount(
  accountId: string,
  input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
  }
): Promise<void> {
  const path = `jointAccounts/${accountId}`;
  const safeOpening = Math.min(MAX_AMOUNT, Math.max(0, roundMoney(input.openingBalance || 0)));
  try {
    await updateDoc(doc(db, 'jointAccounts', accountId), {
      name: clampText(input.name, MAX_NAME_LENGTH) || 'Joint Account',
      institution: clampText(input.institution, MAX_NAME_LENGTH),
      description: clampText(input.description, MAX_DESCRIPTION_LENGTH),
      openingBalance: safeOpening,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteJointAccount(
  accountId: string,
  memberIds: string[],
  entryIds: string[]
): Promise<void> {
  const path = `jointAccounts/${accountId}`;
  try {
    const batch = writeBatch(db);
    for (const mId of memberIds) {
      batch.delete(doc(db, 'jointAccounts', accountId, 'members', mId));
    }
    for (const eId of entryIds) {
      batch.delete(doc(db, 'jointAccounts', accountId, 'entries', eId));
    }
    batch.delete(doc(db, 'jointAccounts', accountId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addJointAccountMember(
  accountId: string,
  name: string,
  email: string,
  currentMemberEmails: string[]
): Promise<string> {
  const memberId = makeSafeId('jmem');
  const cleanEmail = normalizeEmail(email);
  const path = `jointAccounts/${accountId}/members/${memberId}`;
  try {
    if (cleanEmail && cleanEmail.includes('@') && !currentMemberEmails.includes(cleanEmail)) {
      if (currentMemberEmails.length >= 12) {
        throw new Error('A joint account can include at most 12 invited email addresses.');
      }
      await updateDoc(doc(db, 'jointAccounts', accountId), {
        memberEmails: arrayUnion(cleanEmail),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(db, 'jointAccounts', accountId, 'members', memberId), {
      accountId,
      name: clampText(name, MAX_NAME_LENGTH) || 'Member',
      email: cleanEmail,
      uid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return memberId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeJointAccountMember(
  accountId: string,
  member: JointAccountMemberRecord,
  creatorEmailToKeep: string
): Promise<void> {
  const path = `jointAccounts/${accountId}/members/${member.id}`;
  try {
    await deleteDoc(doc(db, 'jointAccounts', accountId, 'members', member.id));
    const cleanEmail = normalizeEmail(member.email);
    if (cleanEmail && cleanEmail !== normalizeEmail(creatorEmailToKeep)) {
      await updateDoc(doc(db, 'jointAccounts', accountId), {
        memberEmails: arrayRemove(cleanEmail),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncJointMemberUidIfNeeded(
  accountId: string,
  member: JointAccountMemberRecord,
  user: User
): Promise<void> {
  if (member.uid) return;
  const userEmail = normalizeEmail(user.email || '');
  if (!userEmail || normalizeEmail(member.email) !== userEmail) return;
  const path = `jointAccounts/${accountId}/members/${member.id}`;
  try {
    await updateDoc(doc(db, 'jointAccounts', accountId, 'members', member.id), {
      uid: user.uid,
      name: clampText(user.displayName || member.name, MAX_NAME_LENGTH) || member.name,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createJointAccountEntry(
  user: User,
  input: JointAccountEntryInput
): Promise<string> {
  const entryId = makeSafeId('jtx');
  const creatorEmail = normalizeEmail(user.email || '');
  const path = `jointAccounts/${input.accountId}/entries/${entryId}`;
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  try {
    await setDoc(doc(db, 'jointAccounts', input.accountId, 'entries', entryId), {
      accountId: input.accountId,
      accountName: clampText(input.accountName, MAX_NAME_LENGTH) || 'Joint Account',
      createdByUid: user.uid,
      createdByEmail: creatorEmail,
      type: input.type,
      title: clampText(input.title, MAX_TITLE_LENGTH) || 'Untitled',
      amount: safeAmount,
      category: input.category,
      date: input.date,
      notes: clampText(input.notes, MAX_NOTES_LENGTH),
      memberId: input.memberId || user.uid,
      memberName: clampText(input.memberName, MAX_NAME_LENGTH) || 'Member',
      memberEmail: normalizeEmail(input.memberEmail || creatorEmail),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return entryId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateJointAccountEntry(
  accountId: string,
  entryId: string,
  input: JointAccountEntryInput
): Promise<void> {
  const path = `jointAccounts/${accountId}/entries/${entryId}`;
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  try {
    await updateDoc(doc(db, 'jointAccounts', accountId, 'entries', entryId), {
      accountName: clampText(input.accountName, MAX_NAME_LENGTH) || 'Joint Account',
      type: input.type,
      title: clampText(input.title, MAX_TITLE_LENGTH) || 'Untitled',
      amount: safeAmount,
      category: input.category,
      date: input.date,
      notes: clampText(input.notes, MAX_NOTES_LENGTH),
      memberId: input.memberId,
      memberName: clampText(input.memberName, MAX_NAME_LENGTH) || 'Member',
      memberEmail: normalizeEmail(input.memberEmail),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteJointAccountEntry(
  accountId: string,
  entryId: string
): Promise<void> {
  const path = `jointAccounts/${accountId}/entries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'jointAccounts', accountId, 'entries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Recurring Expense & Income Rules (/users/{uid}/recurringRules) ---

export interface RecurringRuleInput {
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | import('../types').IncomeCategory;
  frequency: RecurringFrequency;
  billingDay: number;
  startDate: string;
  nextDueDate: string;
  lastPostedDate?: string;
  enabled: boolean;
  targetType: RecurringTargetType;
  targetAccountId: string;
  targetAccountName: string;
  notes: string;
}

export async function createRecurringRule(
  userId: string,
  input: RecurringRuleInput,
  explicitId?: string
): Promise<string> {
  const ruleId = explicitId || makeSafeId('rec');
  const path = `users/${userId}/recurringRules/${ruleId}`;
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const safeDay = Math.min(31, Math.max(1, Math.round(input.billingDay || Number(input.startDate.slice(8, 10)) || 1)));
  try {
    await setDoc(doc(db, 'users', userId, 'recurringRules', ruleId), {
      ownerId: userId,
      type: input.type,
      title: clampText(input.title, MAX_TITLE_LENGTH) || 'Recurring entry',
      amount: safeAmount,
      category: input.category,
      frequency: input.frequency,
      billingDay: safeDay,
      startDate: input.startDate,
      nextDueDate: input.nextDueDate,
      lastPostedDate: input.lastPostedDate || '',
      enabled: Boolean(input.enabled),
      targetType: input.targetType,
      targetAccountId: input.targetType === 'joint' ? input.targetAccountId : '',
      targetAccountName: input.targetType === 'joint' ? clampText(input.targetAccountName, MAX_NAME_LENGTH) : '',
      notes: clampText(input.notes, MAX_NOTES_LENGTH),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ruleId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecurringRule(
  userId: string,
  ruleId: string,
  input: RecurringRuleInput
): Promise<void> {
  const path = `users/${userId}/recurringRules/${ruleId}`;
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const safeDay = Math.min(31, Math.max(1, Math.round(input.billingDay || Number(input.startDate.slice(8, 10)) || 1)));
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringRules', ruleId), {
      type: input.type,
      title: clampText(input.title, MAX_TITLE_LENGTH) || 'Recurring entry',
      amount: safeAmount,
      category: input.category,
      frequency: input.frequency,
      billingDay: safeDay,
      startDate: input.startDate,
      nextDueDate: input.nextDueDate,
      lastPostedDate: input.lastPostedDate || '',
      enabled: Boolean(input.enabled),
      targetType: input.targetType,
      targetAccountId: input.targetType === 'joint' ? input.targetAccountId : '',
      targetAccountName: input.targetType === 'joint' ? clampText(input.targetAccountName, MAX_NAME_LENGTH) : '',
      notes: clampText(input.notes, MAX_NOTES_LENGTH),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleRecurringRule(
  userId: string,
  ruleId: string,
  enabled: boolean
): Promise<void> {
  const path = `users/${userId}/recurringRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringRules', ruleId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringRule(userId: string, ruleId: string): Promise<void> {
  const path = `users/${userId}/recurringRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'recurringRules', ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function addRecurringOccurrenceToBatch(
  batch: ReturnType<typeof writeBatch>,
  user: User,
  selfName: string,
  rule: RecurringRuleRecord,
  dueDate: string,
  existingTxIds: Set<string>,
  existingJointEntryIds: Set<string>
): boolean {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(rule.amount)));
  const creatorEmail = normalizeEmail(user.email || '');
  const cleanTitle = clampText(rule.title, MAX_TITLE_LENGTH) || 'Recurring entry';
  const noteText = clampText(rule.notes || 'Auto-added recurring entry', MAX_NOTES_LENGTH);

  if (rule.targetType === 'joint' && rule.targetAccountId) {
    const entryId = `jrtx_${rule.id}_${dueDate}`.slice(0, 128);
    if (existingJointEntryIds.has(entryId)) return false;
    batch.set(doc(db, 'jointAccounts', rule.targetAccountId, 'entries', entryId), {
      accountId: rule.targetAccountId,
      accountName: clampText(rule.targetAccountName || 'Joint Account', MAX_NAME_LENGTH),
      createdByUid: user.uid,
      createdByEmail: creatorEmail,
      type: rule.type === 'income' ? 'deposit' : 'expense',
      title: cleanTitle,
      amount: safeAmount,
      category: rule.category,
      date: dueDate,
      notes: noteText,
      memberId: user.uid,
      memberName: clampText(selfName, MAX_NAME_LENGTH) || 'Member',
      memberEmail: creatorEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    existingJointEntryIds.add(entryId);
    return true;
  }

  const txId = `rtx_${rule.id}_${dueDate}`.slice(0, 128);
  if (existingTxIds.has(txId)) return false;
  batch.set(doc(db, 'users', user.uid, 'transactions', txId), {
    ownerId: user.uid,
    type: rule.type,
    title: cleanTitle,
    amount: safeAmount,
    personalShare: rule.type === 'expense' ? safeAmount : 0,
    category: rule.category,
    date: dueDate,
    notes: noteText,
    isShared: false,
    groupId: '',
    groupName: '',
    paidByMemberId: 'self',
    paidByMemberName: clampText(selfName, MAX_NAME_LENGTH) || 'You',
    splitMethod: 'none',
    splits: [],
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementDirection: 'none',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  existingTxIds.add(txId);
  return true;
}

/**
 * Posts one occurrence for a recurring rule (e.g., manual "Post now" click)
 * and advances nextDueDate if posting the scheduled due date.
 */
export async function postSingleRecurringOccurrence(
  user: User,
  selfName: string,
  rule: RecurringRuleRecord,
  dueDate: string,
  existingTxIds: Set<string>,
  existingJointEntryIds: Set<string>
): Promise<boolean> {
  const path = `users/${user.uid}/recurringRules/${rule.id}`;
  try {
    const batch = writeBatch(db);
    const created = addRecurringOccurrenceToBatch(
      batch,
      user,
      selfName,
      rule,
      dueDate,
      new Set(existingTxIds),
      new Set(existingJointEntryIds)
    );
    const nextDue =
      dueDate >= rule.nextDueDate
        ? advanceRecurringDate(dueDate, rule.frequency, rule.billingDay)
        : rule.nextDueDate;
    batch.update(doc(db, 'users', user.uid, 'recurringRules', rule.id), {
      lastPostedDate: dueDate,
      nextDueDate: nextDue,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Skips (denies) the current due occurrence of a recurring rule without adding
 * any transaction or joint entry, advancing nextDueDate to the next cycle.
 */
export async function skipRecurringOccurrence(
  userId: string,
  rule: RecurringRuleRecord,
  dueDate: string
): Promise<string> {
  const path = `users/${userId}/recurringRules/${rule.id}`;
  try {
    const baseDate = dueDate >= rule.nextDueDate ? dueDate : rule.nextDueDate;
    const nextDue = advanceRecurringDate(baseDate, rule.frequency, rule.billingDay);
    await updateDoc(doc(db, 'users', userId, 'recurringRules', rule.id), {
      nextDueDate: nextDue,
      updatedAt: serverTimestamp(),
    });
    return nextDue;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Checks all enabled recurring rules with nextDueDate <= today, writes any missing
 * deterministic transactions / joint entries (max 12 catch-ups per rule), and
 * advances each rule's schedule atomically.
 */
export async function processDueRecurringRules(
  user: User,
  selfName: string,
  rules: RecurringRuleRecord[],
  today: string,
  existingTxIds: Set<string>,
  existingJointEntryIds: Set<string>,
  availableJointAccountIds: Set<string>
): Promise<number> {
  let postedCount = 0;
  const txSet = new Set(existingTxIds);
  const jointSet = new Set(existingJointEntryIds);

  for (const rule of rules) {
    if (!rule.enabled || !rule.nextDueDate || rule.nextDueDate > today) continue;
    if (rule.targetType === 'joint' && !availableJointAccountIds.has(rule.targetAccountId)) {
      continue;
    }

    let cursor = rule.nextDueDate;
    let lastPosted = rule.lastPostedDate || '';
    let steps = 0;
    const batch = writeBatch(db);
    let wroteAnyEntry = false;

    while (cursor <= today && steps < 12) {
      const added = addRecurringOccurrenceToBatch(
        batch,
        user,
        selfName,
        rule,
        cursor,
        txSet,
        jointSet
      );
      if (added) {
        wroteAnyEntry = true;
        postedCount += 1;
      }
      lastPosted = cursor;
      cursor = advanceRecurringDate(cursor, rule.frequency, rule.billingDay);
      steps += 1;
    }

    if (steps === 0) continue;

    batch.update(doc(db, 'users', user.uid, 'recurringRules', rule.id), {
      lastPostedDate: lastPosted,
      nextDueDate: cursor,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      // Only swallow missing-doc/duplicate race silently if no new entry needed, otherwise report
      if (wroteAnyEntry) {
        console.error('Failed to auto-post recurring rule', rule.id, err);
      }
    }
  }

  return postedCount;
}

// --- Custom Categories (/users/{uid}/categories) ---

export async function createCustomCategory(
  userId: string,
  name: string,
  kind: CustomCategoryKind
): Promise<CustomCategoryRecord> {
  const cleanName = clampText(name, MAX_CATEGORY_LENGTH);
  const id = makeSafeId('cat');
  const path = `users/${userId}/categories/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'categories', id), {
      ownerId: userId,
      name: cleanName,
      kind,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: userId, name: cleanName, kind };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameCustomCategory(
  userId: string,
  category: CustomCategoryRecord,
  newName: string,
  personalTransactions: TransactionRecord[],
  budgets: BudgetRecord[],
  recurringRules: RecurringRuleRecord[],
  allCategories: CustomCategoryRecord[] = []
): Promise<string> {
  const cleanName = clampText(newName, MAX_CATEGORY_LENGTH);
  const path = `users/${userId}/categories/${category.id}`;
  try {
    const oldName = category.name;
    const isParent = !oldName.includes(':');
    const oldPrefix = `${oldName}:`;
    const mapCategory = (val: string): string | null => {
      if (val === oldName) return cleanName;
      if (isParent && val.startsWith(oldPrefix)) {
        const nextVal = `${cleanName}:${val.slice(oldPrefix.length)}`;
        return nextVal.length <= MAX_CATEGORY_LENGTH ? nextVal : null;
      }
      return null;
    };

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', userId, 'categories', category.id), {
      name: cleanName,
      kind: category.kind,
      updatedAt: serverTimestamp(),
    });

    // Keep child subcategories & matching personal records in sync (capped below 500-op batch limit)
    let ops = 1;
    if (oldName !== cleanName) {
      if (isParent) {
        for (const c of allCategories) {
          if (ops >= 400) break;
          if (c.id === category.id || c.kind !== category.kind) continue;
          const mapped = mapCategory(c.name);
          if (mapped) {
            batch.update(doc(db, 'users', userId, 'categories', c.id), {
              name: mapped,
              kind: c.kind,
              updatedAt: serverTimestamp(),
            });
            ops += 1;
          }
        }
      }
      for (const tx of personalTransactions) {
        if (ops >= 450) break;
        if (tx.isCollaborative) continue;
        const mapped = mapCategory(tx.category);
        if (mapped) {
          batch.update(doc(db, 'users', userId, 'transactions', tx.id), {
            category: mapped,
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        }
      }
      for (const b of budgets) {
        if (ops >= 475) break;
        const mapped = mapCategory(b.category);
        if (mapped) {
          batch.update(doc(db, 'users', userId, 'budgets', b.id), {
            category: mapped,
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        }
      }
      for (const r of recurringRules) {
        if (ops >= 495) break;
        const mapped = mapCategory(r.category);
        if (mapped) {
          batch.update(doc(db, 'users', userId, 'recurringRules', r.id), {
            category: mapped,
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        }
      }
    }

    await batch.commit();
    return cleanName;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomCategory(userId: string, categoryId: string): Promise<void> {
  const path = `users/${userId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

