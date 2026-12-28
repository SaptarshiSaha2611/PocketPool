import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_CATEGORY_LENGTH } from '../constants';
import type {
  BudgetRecord,
  CustomCategoryKind,
  CustomCategoryRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from '../../types';
import { clampText, makeSafeCategorySlug, makeSafeId } from '../validation';

export function getBuiltInTombstoneId(kind: CustomCategoryKind, name: string): string {
  return `builtin_hide_${kind}_${makeSafeCategorySlug(name)}`.slice(0, 128);
}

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

function appendCategoryRenameOps(
  batch: ReturnType<typeof writeBatch>,
  userId: string,
  oldName: string,
  cleanName: string,
  kind: CustomCategoryKind,
  excludeCategoryId: string | null,
  personalTransactions: TransactionRecord[],
  budgets: BudgetRecord[],
  recurringRules: RecurringRuleRecord[],
  allCategories: CustomCategoryRecord[],
  initialOps: number
): void {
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

  let ops = initialOps;
  if (oldName === cleanName) return;

  if (isParent) {
    for (const c of allCategories) {
      if (ops >= 400) break;
      if (c.hidden || c.id === excludeCategoryId || c.kind !== kind) continue;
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
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', userId, 'categories', category.id), {
      name: cleanName,
      kind: category.kind,
      updatedAt: serverTimestamp(),
    });

    appendCategoryRenameOps(
      batch,
      userId,
      category.name,
      cleanName,
      category.kind,
      category.id,
      personalTransactions,
      budgets,
      recurringRules,
      allCategories,
      1
    );

    await batch.commit();
    return cleanName;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function renameBuiltInCategory(
  userId: string,
  oldName: string,
  kind: CustomCategoryKind,
  newName: string,
  personalTransactions: TransactionRecord[],
  budgets: BudgetRecord[],
  recurringRules: RecurringRuleRecord[],
  allCategories: CustomCategoryRecord[] = []
): Promise<string> {
  const cleanOld = clampText(oldName, MAX_CATEGORY_LENGTH);
  const cleanName = clampText(newName, MAX_CATEGORY_LENGTH);
  const tombstoneId = getBuiltInTombstoneId(kind, cleanOld);
  const path = `users/${userId}/categories/${tombstoneId}`;
  try {
    const batch = writeBatch(db);
    let ops = 0;

    // Hide the built-in category using a deterministic tombstone doc
    const existingTombstone = allCategories.find((c) => c.id === tombstoneId);
    const tombstoneRef = doc(db, 'users', userId, 'categories', tombstoneId);
    if (existingTombstone) {
      batch.update(tombstoneRef, {
        name: cleanOld,
        kind,
        hidden: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(tombstoneRef, {
        ownerId: userId,
        name: cleanOld,
        kind,
        hidden: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    ops += 1;

    // If renaming to a previously hidden built-in, unhide it instead of creating a duplicate
    const targetTombstone = allCategories.find(
      (c) =>
        c.hidden &&
        c.kind === kind &&
        c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const existingActive = allCategories.find(
      (c) =>
        !c.hidden &&
        c.kind === kind &&
        c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (targetTombstone) {
      batch.delete(doc(db, 'users', userId, 'categories', targetTombstone.id));
      ops += 1;
    } else if (!existingActive) {
      const newId = makeSafeId('cat');
      batch.set(doc(db, 'users', userId, 'categories', newId), {
        ownerId: userId,
        name: cleanName,
        kind,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    }

    appendCategoryRenameOps(
      batch,
      userId,
      cleanOld,
      cleanName,
      kind,
      null,
      personalTransactions,
      budgets,
      recurringRules,
      allCategories,
      ops
    );

    await batch.commit();
    return cleanName;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function hideBuiltInCategory(
  userId: string,
  name: string,
  kind: CustomCategoryKind,
  existingTombstone?: CustomCategoryRecord,
  childCategoryIds: string[] = []
): Promise<void> {
  const cleanName = clampText(name, MAX_CATEGORY_LENGTH);
  const tombstoneId = getBuiltInTombstoneId(kind, cleanName);
  const path = `users/${userId}/categories/${tombstoneId}`;
  try {
    if (childCategoryIds.length === 0) {
      const ref = doc(db, 'users', userId, 'categories', tombstoneId);
      if (existingTombstone) {
        await updateDoc(ref, {
          name: cleanName,
          kind,
          hidden: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: userId,
          name: cleanName,
          kind,
          hidden: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }

    const batch = writeBatch(db);
    const ref = doc(db, 'users', userId, 'categories', tombstoneId);
    if (existingTombstone) {
      batch.update(ref, {
        name: cleanName,
        kind,
        hidden: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        ownerId: userId,
        name: cleanName,
        kind,
        hidden: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const childId of childCategoryIds.slice(0, 400)) {
      batch.delete(doc(db, 'users', userId, 'categories', childId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function restoreBuiltInCategories(
  userId: string,
  tombstones: CustomCategoryRecord[]
): Promise<void> {
  if (tombstones.length === 0) return;
  const path = `users/${userId}/categories`;
  try {
    const batch = writeBatch(db);
    for (const t of tombstones.slice(0, 450)) {
      batch.delete(doc(db, 'users', userId, 'categories', t.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCustomCategory(
  userId: string,
  categoryId: string,
  childCategoryIds: string[] = []
): Promise<void> {
  const path = `users/${userId}/categories/${categoryId}`;
  try {
    if (childCategoryIds.length === 0) {
      await deleteDoc(doc(db, 'users', userId, 'categories', categoryId));
      return;
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', userId, 'categories', categoryId));
    for (const childId of childCategoryIds.slice(0, 400)) {
      batch.delete(doc(db, 'users', userId, 'categories', childId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
