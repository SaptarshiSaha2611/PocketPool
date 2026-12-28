import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_AMOUNT, MAX_CATEGORY_LENGTH } from '../constants';
import type { BudgetRecord, ExpenseCategory } from '../../types';
import { clampText, makeSafeCategorySlug, roundMoney } from '../validation';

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
  const ref = doc(db, 'users', userId, 'budgets', id);
  try {
    const exists = existingBudget ? true : (await getDoc(ref)).exists();
    if (exists) {
      await updateDoc(ref, {
        category: cleanCategory,
        monthlyLimit: safeLimit,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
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
