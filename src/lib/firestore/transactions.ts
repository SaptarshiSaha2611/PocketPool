import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { StatementImportEntry } from '../../data/iciciStatementDec2026';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_AMOUNT,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHOTO_URL_LENGTH,
  MAX_SPLITS,
  MAX_TITLE_LENGTH,
} from '../constants';
import type {
  CurrencyCode,
  PaymentMode,
  SettlementDirection,
  SplitEntry,
  SplitMethod,
  TransactionCategory,
  TransactionType,
} from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';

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
  paymentMode?: PaymentMode;
  creditCardId?: string;
  creditCardName?: string;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const profilePath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName =
    clampText(user.displayName || user.email?.split('@')[0] || 'User', MAX_NAME_LENGTH) || 'User';
  const email = clampText(user.email || `${user.uid}@local`, MAX_EMAIL_LENGTH);
  const photoURL = clampText(user.photoURL || '', MAX_PHOTO_URL_LENGTH);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, profilePath);
    }
  } else {
    const existing = snap.data();
    const expectedKeys = new Set(['uid', 'displayName', 'email', 'photoURL', 'createdAt', 'updatedAt']);
    const existingKeys = Object.keys(existing);
    const hasCanonicalSchema =
      existing.uid === user.uid &&
      existing.createdAt != null &&
      existingKeys.length === expectedKeys.size &&
      existingKeys.every((k) => expectedKeys.has(k));

    if (
      hasCanonicalSchema &&
      ((existing.displayName ?? '') !== displayName ||
        (existing.email ?? '') !== email ||
        (existing.photoURL ?? '') !== photoURL)
    ) {
      try {
        await updateDoc(ref, {
          displayName,
          email,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, profilePath);
      }
    }
  }

  const prefPath = `users/${user.uid}/settings/preferences`;
  const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences');
  let prefSnap;
  try {
    prefSnap = await getDoc(prefRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, prefPath);
  }

  if (!prefSnap.exists()) {
    try {
      await setDoc(prefRef, {
        ownerId: user.uid,
        currency: 'USD',
        monthlyIncomeGoal: 6000,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, prefPath);
    }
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

export function buildTransactionPayload(userId: string, input: TransactionInput, isCreate: boolean) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const safePersonalShare = Math.min(
    safeAmount,
    Math.max(0, roundMoney(input.type === 'expense' ? input.personalShare : 0))
  );
  const safeSplits = input.splits.slice(0, MAX_SPLITS).map((s) => ({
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
    paymentMode: input.type === 'expense' ? input.paymentMode || 'none' : 'none',
    creditCardId:
      input.type === 'expense' && input.paymentMode === 'credit_card'
        ? input.creditCardId || ''
        : '',
    creditCardName:
      input.type === 'expense' && input.paymentMode === 'credit_card'
        ? clampText(input.creditCardName || '', MAX_NAME_LENGTH)
        : '',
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

export async function deleteTransactionsBatch(
  userId: string,
  txIds: string[],
  onProgress?: (deleted: number, total: number) => void
): Promise<number> {
  const uniqueIds = Array.from(new Set(txIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const CHUNK_SIZE = 400;
  let deleted = 0;

  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const txId of chunk) {
      batch.delete(doc(db, 'users', userId, 'transactions', txId));
    }
    try {
      await batch.commit();
      deleted += chunk.length;
      onProgress?.(deleted, uniqueIds.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${userId}/transactions`);
    }
  }

  return deleted;
}

export async function importStatementTransactions(
  userId: string,
  selfName: string,
  entries: StatementImportEntry[],
  existingIds: Set<string>,
  onProgress?: (written: number, total: number) => void
): Promise<{ imported: number; skipped: number }> {
  const toImport = entries.filter((e) => !existingIds.has(e.id));
  const skipped = entries.length - toImport.length;
  if (toImport.length === 0) return { imported: 0, skipped };

  const CHUNK_SIZE = 400;
  let written = 0;

  for (let i = 0; i < toImport.length; i += CHUNK_SIZE) {
    const chunk = toImport.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      const ref = doc(db, 'users', userId, 'transactions', entry.id);
      const payload = buildTransactionPayload(
        userId,
        {
          type: entry.type,
          title: entry.title,
          amount: entry.amount,
          personalShare: entry.type === 'expense' ? entry.amount : 0,
          category: entry.category,
          date: entry.date,
          notes: entry.notes,
          isShared: false,
          groupId: '',
          groupName: '',
          paidByMemberId: 'self',
          paidByMemberName: selfName,
          paidByMemberEmail: '',
          splitMethod: 'none',
          splits: [],
          settlementCounterpartyId: '',
          settlementCounterpartyName: '',
          settlementCounterpartyEmail: '',
          settlementDirection: 'none',
        },
        true
      );
      batch.set(ref, payload);
    }
    try {
      await batch.commit();
      written += chunk.length;
      onProgress?.(written, toImport.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${userId}/transactions`);
    }
  }

  return { imported: written, skipped };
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
