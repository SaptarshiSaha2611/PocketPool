import {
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
  MAX_ID_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
} from '../constants';
import type {
  ExpenseCategory,
  IncomeCategory,
  RecurringFrequency,
  RecurringRuleRecord,
  RecurringTargetType,
} from '../../types';
import {
  advanceRecurringDate,
  clampText,
  JOINT_POOL_MEMBER_ID,
  JOINT_POOL_MEMBER_NAME,
  makeSafeId,
  roundMoney,
} from '../validation';
import { normalizeEmail } from './helpers';

export interface RecurringRuleInput {
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | IncomeCategory;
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

function buildRecurringPayload(input: RecurringRuleInput) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  const safeDay = Math.min(
    31,
    Math.max(1, Math.round(input.billingDay || Number(input.startDate.slice(8, 10)) || 1))
  );
  return {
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
    targetAccountName:
      input.targetType === 'joint' ? clampText(input.targetAccountName, MAX_NAME_LENGTH) : '',
    notes: clampText(input.notes, MAX_NOTES_LENGTH),
    updatedAt: serverTimestamp(),
  };
}

export async function createRecurringRule(
  userId: string,
  input: RecurringRuleInput,
  explicitId?: string
): Promise<string> {
  const ruleId = explicitId || makeSafeId('rec');
  const path = `users/${userId}/recurringRules/${ruleId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'recurringRules', ruleId), {
      ownerId: userId,
      ...buildRecurringPayload(input),
      createdAt: serverTimestamp(),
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
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringRules', ruleId), buildRecurringPayload(input));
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
  const noteText = clampText(rule.notes || 'Approved recurring entry', MAX_NOTES_LENGTH);

  if (rule.targetType === 'joint' && rule.targetAccountId) {
    const entryId = `jrtx_${rule.id}_${dueDate}`.slice(0, MAX_ID_LENGTH);
    if (existingJointEntryIds.has(entryId)) return false;
      const isDeposit = rule.type === 'income';
      batch.set(doc(db, 'jointAccounts', rule.targetAccountId, 'entries', entryId), {
        accountId: rule.targetAccountId,
        accountName: clampText(rule.targetAccountName || 'Joint Account', MAX_NAME_LENGTH),
        createdByUid: user.uid,
        createdByEmail: creatorEmail,
        type: isDeposit ? 'deposit' : 'expense',
        title: cleanTitle,
        amount: safeAmount,
        category: rule.category,
        date: dueDate,
        notes: noteText,
        memberId: isDeposit ? user.uid : JOINT_POOL_MEMBER_ID,
        memberName: isDeposit ? clampText(selfName, MAX_NAME_LENGTH) || 'Member' : JOINT_POOL_MEMBER_NAME,
        memberEmail: isDeposit ? creatorEmail : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    existingJointEntryIds.add(entryId);
    return true;
  }

  const txId = `rtx_${rule.id}_${dueDate}`.slice(0, MAX_ID_LENGTH);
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
 * Posts one occurrence for a recurring rule (approval or manual "Post now")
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
