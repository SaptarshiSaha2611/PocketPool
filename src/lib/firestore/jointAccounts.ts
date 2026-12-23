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
  MAX_TITLE_LENGTH,
} from '../constants';
import type {
  JointAccountEntryType,
  JointAccountMemberRecord,
  JointEntryCategory,
} from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';
import { normalizeEmail } from './helpers';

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
  const memberEmails = Array.from(memberEmailsSet).slice(0, MAX_MEMBER_EMAILS);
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
      if (currentMemberEmails.length >= MAX_MEMBER_EMAILS) {
        throw new Error(`A joint account can include at most ${MAX_MEMBER_EMAILS} invited email addresses.`);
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
