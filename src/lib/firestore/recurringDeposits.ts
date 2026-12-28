import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_AMOUNT,
  MAX_CATEGORY_LENGTH,
  MAX_INTEREST_RATE,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
} from '../constants';
import type { RdCompounding, RecurringDepositRecord } from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';

export interface RecurringDepositInput {
  name: string;
  category: string;
  monthlyAmount: number;
  interestRate: number;
  compounding: RdCompounding;
  startDate: string;
  endDate: string;
  notes?: string;
}

function sanitizeCompounding(val: RdCompounding): RdCompounding {
  if (val === 'monthly' || val === 'half_yearly' || val === 'yearly') return val;
  return 'quarterly';
}

function buildRecurringDepositPayload(userId: string, input: RecurringDepositInput) {
  const cleanName = clampText(input.name, MAX_NAME_LENGTH);
  const cleanCategory = clampText(input.category || '', MAX_CATEGORY_LENGTH).replace(/[<>]/g, '');
  const cleanMonthly = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.monthlyAmount)));
  const cleanRate = Math.min(MAX_INTEREST_RATE, Math.max(0, roundMoney(input.interestRate)));
  const cleanCompounding = sanitizeCompounding(input.compounding);
  const cleanNotes = clampText(input.notes || '', MAX_NOTES_LENGTH);
  return {
    ownerId: userId,
    name: cleanName,
    category: cleanCategory,
    monthlyAmount: cleanMonthly,
    interestRate: cleanRate,
    compounding: cleanCompounding,
    startDate: input.startDate,
    endDate: input.endDate,
    notes: cleanNotes,
  };
}

export async function createRecurringDeposit(
  userId: string,
  input: RecurringDepositInput
): Promise<RecurringDepositRecord> {
  const id = makeSafeId('rd');
  const path = `users/${userId}/recurringDeposits/${id}`;
  const data = buildRecurringDepositPayload(userId, input);
  try {
    await setDoc(doc(db, 'users', userId, 'recurringDeposits', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecurringDeposit(
  userId: string,
  rdId: string,
  input: RecurringDepositInput
): Promise<void> {
  const path = `users/${userId}/recurringDeposits/${rdId}`;
  const data = buildRecurringDepositPayload(userId, input);
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringDeposits', rdId), {
      name: data.name,
      category: data.category,
      monthlyAmount: data.monthlyAmount,
      interestRate: data.interestRate,
      compounding: data.compounding,
      startDate: data.startDate,
      endDate: data.endDate,
      notes: data.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringDeposit(userId: string, rdId: string): Promise<void> {
  const path = `users/${userId}/recurringDeposits/${rdId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'recurringDeposits', rdId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
