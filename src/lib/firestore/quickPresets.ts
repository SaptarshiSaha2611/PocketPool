import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_AMOUNT, MAX_NAME_LENGTH, MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from '../constants';
import type { ExpenseCategory, IncomeCategory, RecurringTargetType } from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';

export interface QuickPresetInput {
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | IncomeCategory;
  targetType: RecurringTargetType;
  targetAccountId: string;
  targetAccountName: string;
  notes: string;
}

function buildQuickPresetPayload(input: QuickPresetInput) {
  const safeAmount = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.amount)));
  return {
    type: input.type,
    title: clampText(input.title, MAX_TITLE_LENGTH) || 'Quick entry',
    amount: safeAmount,
    category: input.category,
    targetType: input.targetType,
    targetAccountId: input.targetType === 'joint' ? input.targetAccountId : '',
    targetAccountName:
      input.targetType === 'joint' ? clampText(input.targetAccountName, MAX_NAME_LENGTH) : '',
    notes: clampText(input.notes, MAX_NOTES_LENGTH),
    updatedAt: serverTimestamp(),
  };
}

export async function createQuickPreset(
  userId: string,
  input: QuickPresetInput
): Promise<string> {
  const presetId = makeSafeId('qp');
  const path = `users/${userId}/quickPresets/${presetId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'quickPresets', presetId), {
      ownerId: userId,
      ...buildQuickPresetPayload(input),
      createdAt: serverTimestamp(),
    });
    return presetId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateQuickPreset(
  userId: string,
  presetId: string,
  input: QuickPresetInput
): Promise<void> {
  const path = `users/${userId}/quickPresets/${presetId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'quickPresets', presetId), buildQuickPresetPayload(input));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteQuickPreset(userId: string, presetId: string): Promise<void> {
  const path = `users/${userId}/quickPresets/${presetId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'quickPresets', presetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
