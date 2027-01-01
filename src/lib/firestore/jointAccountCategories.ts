import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MAX_CATEGORY_LENGTH } from '../constants';
import type {
  CustomCategoryKind,
  CustomCategoryRecord,
  JointAccountEntryRecord,
} from '../../types';
import { clampText, makeSafeId } from '../validation';
import { getBuiltInTombstoneId } from './categories';

export async function createJointAccountCategory(
  accountId: string,
  name: string,
  kind: CustomCategoryKind
): Promise<CustomCategoryRecord> {
  const cleanName = clampText(name, MAX_CATEGORY_LENGTH);
  const id = makeSafeId('jcat');
  const path = `jointAccounts/${accountId}/categories/${id}`;
  try {
    await setDoc(doc(db, 'jointAccounts', accountId, 'categories', id), {
      accountId,
      name: cleanName,
      kind,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: accountId, name: cleanName, kind };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

function appendJointCategoryRenameOps(
  batch: ReturnType<typeof writeBatch>,
  accountId: string,
  oldName: string,
  cleanName: string,
  kind: CustomCategoryKind,
  excludeCategoryId: string | null,
  entries: JointAccountEntryRecord[],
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
        batch.update(doc(db, 'jointAccounts', accountId, 'categories', c.id), {
          name: mapped,
          kind: c.kind,
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      }
    }
  }

  for (const entry of entries) {
    if (ops >= 490) break;
    const mapped = mapCategory(entry.category);
    if (mapped) {
      batch.update(doc(db, 'jointAccounts', accountId, 'entries', entry.id), {
        category: mapped,
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    }
  }
}

export async function renameJointAccountCategory(
  accountId: string,
  category: CustomCategoryRecord,
  newName: string,
  entries: JointAccountEntryRecord[],
  allCategories: CustomCategoryRecord[] = []
): Promise<string> {
  const cleanName = clampText(newName, MAX_CATEGORY_LENGTH);
  const path = `jointAccounts/${accountId}/categories/${category.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'jointAccounts', accountId, 'categories', category.id), {
      name: cleanName,
      kind: category.kind,
      updatedAt: serverTimestamp(),
    });

    appendJointCategoryRenameOps(
      batch,
      accountId,
      category.name,
      cleanName,
      category.kind,
      category.id,
      entries,
      allCategories,
      1
    );

    await batch.commit();
    return cleanName;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function renameBuiltInJointCategory(
  accountId: string,
  oldName: string,
  kind: CustomCategoryKind,
  newName: string,
  entries: JointAccountEntryRecord[],
  allCategories: CustomCategoryRecord[] = []
): Promise<string> {
  const cleanOld = clampText(oldName, MAX_CATEGORY_LENGTH);
  const cleanName = clampText(newName, MAX_CATEGORY_LENGTH);
  const tombstoneId = getBuiltInTombstoneId(kind, cleanOld);
  const path = `jointAccounts/${accountId}/categories/${tombstoneId}`;
  try {
    const batch = writeBatch(db);
    let ops = 0;

    const existingTombstone = allCategories.find((c) => c.id === tombstoneId);
    const tombstoneRef = doc(db, 'jointAccounts', accountId, 'categories', tombstoneId);
    if (existingTombstone) {
      batch.update(tombstoneRef, {
        name: cleanOld,
        kind,
        hidden: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(tombstoneRef, {
        accountId,
        name: cleanOld,
        kind,
        hidden: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    ops += 1;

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
      batch.delete(doc(db, 'jointAccounts', accountId, 'categories', targetTombstone.id));
      ops += 1;
    } else if (!existingActive) {
      const newId = makeSafeId('jcat');
      batch.set(doc(db, 'jointAccounts', accountId, 'categories', newId), {
        accountId,
        name: cleanName,
        kind,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    }

    appendJointCategoryRenameOps(
      batch,
      accountId,
      cleanOld,
      cleanName,
      kind,
      null,
      entries,
      allCategories,
      ops
    );

    await batch.commit();
    return cleanName;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function hideBuiltInJointCategory(
  accountId: string,
  name: string,
  kind: CustomCategoryKind,
  existingTombstone?: CustomCategoryRecord,
  childCategoryIds: string[] = []
): Promise<void> {
  const cleanName = clampText(name, MAX_CATEGORY_LENGTH);
  const tombstoneId = getBuiltInTombstoneId(kind, cleanName);
  const path = `jointAccounts/${accountId}/categories/${tombstoneId}`;
  try {
    if (childCategoryIds.length === 0) {
      const ref = doc(db, 'jointAccounts', accountId, 'categories', tombstoneId);
      if (existingTombstone) {
        await updateDoc(ref, {
          name: cleanName,
          kind,
          hidden: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          accountId,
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
    const ref = doc(db, 'jointAccounts', accountId, 'categories', tombstoneId);
    if (existingTombstone) {
      batch.update(ref, {
        name: cleanName,
        kind,
        hidden: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        accountId,
        name: cleanName,
        kind,
        hidden: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const childId of childCategoryIds.slice(0, 400)) {
      batch.delete(doc(db, 'jointAccounts', accountId, 'categories', childId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function restoreBuiltInJointCategories(
  accountId: string,
  tombstones: CustomCategoryRecord[]
): Promise<void> {
  if (tombstones.length === 0) return;
  const path = `jointAccounts/${accountId}/categories`;
  try {
    const batch = writeBatch(db);
    for (const t of tombstones.slice(0, 450)) {
      batch.delete(doc(db, 'jointAccounts', accountId, 'categories', t.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteJointAccountCategory(
  accountId: string,
  categoryId: string,
  childCategoryIds: string[] = []
): Promise<void> {
  const path = `jointAccounts/${accountId}/categories/${categoryId}`;
  try {
    if (childCategoryIds.length === 0) {
      await deleteDoc(doc(db, 'jointAccounts', accountId, 'categories', categoryId));
      return;
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'jointAccounts', accountId, 'categories', categoryId));
    for (const childId of childCategoryIds.slice(0, 400)) {
      batch.delete(doc(db, 'jointAccounts', accountId, 'categories', childId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
