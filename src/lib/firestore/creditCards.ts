import {
  deleteDoc,
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_AMOUNT, MAX_NAME_LENGTH, MAX_NOTES_LENGTH } from '../constants';
import type { CreditCardPaymentRecord, CreditCardRecord } from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';

function sanitizeStatementDay(statementDay?: number): number | undefined {
  if (typeof statementDay !== 'number' || !Number.isFinite(statementDay)) return undefined;
  const rounded = Math.trunc(statementDay);
  if (rounded < 1 || rounded > 31) return undefined;
  return rounded;
}

export async function createCreditCard(
  userId: string,
  name: string,
  statementDay?: number
): Promise<CreditCardRecord> {
  const cleanName = clampText(name, MAX_NAME_LENGTH);
  const cleanDay = sanitizeStatementDay(statementDay);
  const id = makeSafeId('cc');
  const path = `users/${userId}/creditCards/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: userId,
    name: cleanName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDay !== undefined) {
    payload.statementDay = cleanDay;
  }
  try {
    await setDoc(doc(db, 'users', userId, 'creditCards', id), payload);
    return {
      id,
      ownerId: userId,
      name: cleanName,
      ...(cleanDay !== undefined ? { statementDay: cleanDay } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCreditCard(
  userId: string,
  cardId: string,
  updates: { name: string; statementDay?: number }
): Promise<void> {
  const cleanName = clampText(updates.name, MAX_NAME_LENGTH);
  const cleanDay = sanitizeStatementDay(updates.statementDay);
  const path = `users/${userId}/creditCards/${cardId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'creditCards', cardId), {
      name: cleanName,
      statementDay: cleanDay !== undefined ? cleanDay : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCreditCard(userId: string, cardId: string): Promise<void> {
  const path = `users/${userId}/creditCards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'creditCards', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface CreditCardPaymentInput {
  cardId: string;
  cardName: string;
  cycleKey: string; // YYYY-MM
  amount: number;
  paidDate: string; // YYYY-MM-DD
  notes?: string;
}

export async function createCreditCardPayment(
  userId: string,
  input: CreditCardPaymentInput
): Promise<CreditCardPaymentRecord> {
  const cleanName = clampText(input.cardName, MAX_NAME_LENGTH);
  const cleanAmount = Math.min(MAX_AMOUNT, roundMoney(input.amount));
  const cleanNotes = clampText(input.notes || '', MAX_NOTES_LENGTH);
  const id = makeSafeId('ccp');
  const path = `users/${userId}/creditCardPayments/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'creditCardPayments', id), {
      ownerId: userId,
      cardId: input.cardId,
      cardName: cleanName,
      cycleKey: input.cycleKey,
      amount: cleanAmount,
      paidDate: input.paidDate,
      notes: cleanNotes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: userId,
      cardId: input.cardId,
      cardName: cleanName,
      cycleKey: input.cycleKey,
      amount: cleanAmount,
      paidDate: input.paidDate,
      notes: cleanNotes,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCreditCardPayment(
  userId: string,
  paymentId: string
): Promise<void> {
  const path = `users/${userId}/creditCardPayments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'creditCardPayments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
