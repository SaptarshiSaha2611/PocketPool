import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { MAX_DESCRIPTION_LENGTH, MAX_EMAIL_LENGTH, MAX_NAME_LENGTH } from './constants';
import type { GroupCategory, GroupMemberRecord, GroupRecord, TransactionRecord } from '../types';
import { clampText, makeSafeId } from './validation';
import { normalizeEmail } from './firestore/helpers';
import { createSharedExpense, createSharedGroupWithMembers } from './firestore/sharedGroups';

/**
 * Legacy single-owner groups (/users/{uid}/groups) and migration into collaborative
 * /sharedGroups. Isolated in this module so it can be removed once all users migrate.
 */

export async function updateGroup(
  userId: string,
  groupId: string,
  input: {
    name?: string;
    category?: GroupCategory;
    description?: string;
    defaultSplit?: 'equal' | 'exact' | 'percentage';
    simplifyDebts?: boolean;
  }
): Promise<void> {
  const path = `users/${userId}/groups/${groupId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (input.name !== undefined) patch.name = clampText(input.name, MAX_NAME_LENGTH) || 'Group';
  if (input.category !== undefined) patch.category = input.category;
  if (input.description !== undefined) {
    patch.description = clampText(input.description, MAX_DESCRIPTION_LENGTH);
  }
  if (input.defaultSplit !== undefined) patch.defaultSplit = input.defaultSplit;
  if (input.simplifyDebts !== undefined) patch.simplifyDebts = input.simplifyDebts;

  try {
    await updateDoc(doc(db, 'users', userId, 'groups', groupId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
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
    if (tx.groupId !== legacyGroup.id || tx.type === 'income') continue;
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
      paidByMemberEmail: emailByMemberId.get(tx.paidByMemberId) || '',
      splitMethod: tx.splitMethod,
      splits: tx.splits.map((s) => ({
        ...s,
        memberEmail: emailByMemberId.get(s.isSelf ? 'self' : s.memberId) || '',
      })),
      settlementCounterpartyId: tx.settlementCounterpartyId,
      settlementCounterpartyName: tx.settlementCounterpartyName,
      settlementCounterpartyEmail: emailByMemberId.get(tx.settlementCounterpartyId) || '',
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
