import {
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_AMOUNT,
  MAX_DESCRIPTION_LENGTH,
  MAX_MEMBER_EMAILS,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SPLITS,
  MAX_TITLE_LENGTH,
} from '../constants';
import type { GroupCategory, GroupMemberRecord } from '../../types';
import { clampText, isValidIdString, makeSafeCategorySlug, makeSafeId, roundMoney } from '../validation';
import { isEmailLike, normalizeEmail, normalizeInviteMemberInput } from './helpers';
import type { TransactionInput } from './transactions';

export { normalizeEmail };

function ensureSafeMemberId(rawId: string, fallback: string): string {
  const trimmed = (rawId || '').trim();
  if (trimmed && isValidIdString(trimmed)) return trimmed;
  if (trimmed) return `mem_${makeSafeCategorySlug(trimmed)}`.slice(0, 128);
  return fallback;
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

  const normalizedMembers = input.members.map((m) => normalizeInviteMemberInput(m.name, m.email));
  const memberEmailsSet = new Set<string>([creatorEmail]);
  for (const m of normalizedMembers) {
    if (m.email && isEmailLike(m.email)) {
      memberEmailsSet.add(m.email);
    }
  }
  const memberEmails = Array.from(memberEmailsSet).slice(0, MAX_MEMBER_EMAILS);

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

    for (const m of normalizedMembers) {
      if (!m.name || m.email === creatorEmail) continue;
      const mId = makeSafeId('smem');
      batch.set(doc(db, 'sharedGroups', groupId, 'members', mId), {
        groupId,
        name: m.name,
        email: m.email,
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
  const normalized = normalizeInviteMemberInput(name, email);
  const cleanEmail = normalized.email;
  const cleanName = normalized.name || 'Member';
  const existingEmailsLower = new Set(currentMemberEmails.map((e) => normalizeEmail(e)));
  const path = `sharedGroups/${groupId}/members/${memberId}`;
  try {
    if (cleanEmail && isEmailLike(cleanEmail) && !existingEmailsLower.has(cleanEmail)) {
      if (existingEmailsLower.size >= MAX_MEMBER_EMAILS) {
        throw new Error(`A shared group can include at most ${MAX_MEMBER_EMAILS} invited email addresses.`);
      }
      await updateDoc(doc(db, 'sharedGroups', groupId), {
        memberEmails: arrayUnion(cleanEmail),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(db, 'sharedGroups', groupId, 'members', memberId), {
      groupId,
      name: cleanName,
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

export async function updateSharedGroup(
  groupId: string,
  input: {
    name?: string;
    category?: GroupCategory;
    description?: string;
    defaultSplit?: 'equal' | 'exact' | 'percentage';
    simplifyDebts?: boolean;
  }
): Promise<void> {
  const path = `sharedGroups/${groupId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (input.name !== undefined) patch.name = clampText(input.name, MAX_NAME_LENGTH) || 'Shared Group';
  if (input.category !== undefined) patch.category = input.category;
  if (input.description !== undefined) {
    patch.description = clampText(input.description, MAX_DESCRIPTION_LENGTH);
  }
  if (input.defaultSplit !== undefined) patch.defaultSplit = input.defaultSplit;
  if (input.simplifyDebts !== undefined) patch.simplifyDebts = input.simplifyDebts;

  try {
    await updateDoc(doc(db, 'sharedGroups', groupId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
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

function buildSharedExpensePayload(user: User, input: TransactionInput, isCreate: boolean) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const creatorEmail = normalizeEmail(user.email || '');

  const paidByEmail = normalizeEmail(
    input.paidByMemberEmail || (input.paidByMemberId === 'self' ? creatorEmail : '')
  );

  const safeSplits =
    input.type === 'expense'
      ? input.splits.slice(0, MAX_SPLITS).map((s) => ({
          memberId: s.isSelf ? user.uid : ensureSafeMemberId(s.memberId, 'member'),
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
      settlementToMemberId = user.uid;
      settlementToMemberName = clampText(user.displayName || creatorEmail.split('@')[0] || 'Member', MAX_NAME_LENGTH);
      settlementToMemberEmail = creatorEmail;
    } else {
      settlementToMemberId = ensureSafeMemberId(input.settlementCounterpartyId, 'member');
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
    paidByMemberId:
      input.paidByMemberId === 'self'
        ? user.uid
        : ensureSafeMemberId(input.paidByMemberId, 'member'),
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
