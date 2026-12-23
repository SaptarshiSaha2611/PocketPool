import { deleteDoc, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_CATEGORY_LENGTH } from '../constants';
import type {
  BudgetRecord,
  CustomCategoryKind,
  CustomCategoryRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from '../../types';
import { clampText, makeSafeId } from '../validation';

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
