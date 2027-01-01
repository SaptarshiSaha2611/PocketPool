import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { QUERY_LIMITS } from '../lib/constants';
import { deleteJointAccount, syncJointMemberUidIfNeeded } from '../lib/firestore/jointAccounts';
import type {
  CustomCategoryKind,
  CustomCategoryRecord,
  JointAccountEntryRecord,
  JointAccountMemberRecord,
  JointAccountRecord,
} from '../types';
import type { TruncationItem } from './usePersonalData';

export function useJointAccounts(
  authReady: boolean,
  user: User | null,
  userEmailLower: string,
  onError: (err: unknown) => void
) {
  const uid = user?.uid ?? null;
  const [jointAccounts, setJointAccounts] = useState<JointAccountRecord[]>([]);
  const [confirmedJointAccountIds, setConfirmedJointAccountIds] = useState<string[]>([]);
  const [jointMembersByAccount, setJointMembersByAccount] = useState<Record<string, JointAccountMemberRecord[]>>({});
  const [jointEntriesByAccount, setJointEntriesByAccount] = useState<Record<string, JointAccountEntryRecord[]>>({});
  const [jointCategoriesByAccount, setJointCategoriesByAccount] = useState<Record<string, CustomCategoryRecord[]>>({});
  const [truncated, setTruncated] = useState<Record<string, TruncationItem>>({});
  const syncedJointMemberIdsRef = useRef<Set<string>>(new Set());
  const deletingJointAccountIdsRef = useRef<Set<string>>(new Set());

  const markTruncated = (key: string, label: string, max: number, size: number) => {
    setTruncated((prev) => {
      const hit = size >= max;
      if (hit && prev[key]?.limit === max) return prev;
      if (!hit && !prev[key]) return prev;
      const next = { ...prev };
      if (hit) next[key] = { key, label, limit: max };
      else delete next[key];
      return next;
    });
  };

  useEffect(() => {
    syncedJointMemberIdsRef.current.clear();
    deletingJointAccountIdsRef.current.clear();
    if (!authReady || !uid || !userEmailLower) {
      setJointAccounts([]);
      setConfirmedJointAccountIds([]);
      setJointMembersByAccount({});
      setJointEntriesByAccount({});
      setJointCategoriesByAccount({});
      setTruncated({});
      return;
    }

    const path = 'jointAccounts';
    const q = query(
      collection(db, path),
      where('memberEmails', 'array-contains', userEmailLower),
      limit(QUERY_LIMITS.jointAccounts)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const activeDocs = snap.docs.filter((d) => !deletingJointAccountIdsRef.current.has(d.id));
        setJointAccounts(
          activeDocs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              createdByUid: String(data.createdByUid || ''),
              name: String(data.name || 'Joint Account'),
              institution: String(data.institution || ''),
              description: String(data.description || ''),
              openingBalance: typeof data.openingBalance === 'number' ? data.openingBalance : 0,
              memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails : [],
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            } as JointAccountRecord;
          })
        );
        setConfirmedJointAccountIds(
          activeDocs
            .filter((d) => !d.metadata.hasPendingWrites)
            .map((d) => d.id)
            .sort()
        );
        markTruncated('jointAccounts', 'Joint accounts', QUERY_LIMITS.jointAccounts, snap.size);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrapped) {
          onError(wrapped);
        }
      }
    );
    return unsub;
  }, [authReady, uid, userEmailLower, onError]);

  const jointAccountIdsKey = useMemo(
    () => confirmedJointAccountIds.join(','),
    [confirmedJointAccountIds]
  );

  useEffect(() => {
    if (!authReady || !uid || !userEmailLower || !jointAccountIdsKey) {
      setJointMembersByAccount({});
      setJointEntriesByAccount({});
      setJointCategoriesByAccount({});
      return;
    }
    const ids = jointAccountIdsKey.split(',').filter(Boolean);
    const unsubs: Array<() => void> = [];

    for (const accountId of ids) {
      const mPath = `jointAccounts/${accountId}/members`;
      unsubs.push(
        onSnapshot(
          query(collection(db, mPath), limit(QUERY_LIMITS.jointAccountMembers)),
          (snap) => {
            const list: JointAccountMemberRecord[] = snap.docs.map((d) => {
              const data = d.data();
              const email = String(data.email || '').trim().toLowerCase();
              const isSelf = Boolean(email) && email === userEmailLower;
              const rec: JointAccountMemberRecord = {
                id: d.id,
                accountId,
                name: String(data.name || 'Member'),
                email,
                uid: String(data.uid || ''),
                isSelf,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              };
              if (
                user &&
                isSelf &&
                !rec.uid &&
                !syncedJointMemberIdsRef.current.has(`${accountId}:${d.id}`)
              ) {
                syncedJointMemberIdsRef.current.add(`${accountId}:${d.id}`);
                void syncJointMemberUidIfNeeded(accountId, rec, user).catch(console.error);
              }
              return rec;
            });
            setJointMembersByAccount((prev) => ({ ...prev, [accountId]: list }));
          },
          (err) => {
            if (deletingJointAccountIdsRef.current.has(accountId)) return;
            try {
              handleFirestoreError(err, OperationType.LIST, mPath);
            } catch (wrapped) {
              onError(wrapped);
            }
          }
        )
      );

      const ePath = `jointAccounts/${accountId}/entries`;
      unsubs.push(
        onSnapshot(
          query(collection(db, ePath), limit(QUERY_LIMITS.jointAccountEntries)),
          (snap) => {
            setJointEntriesByAccount((prev) => ({
              ...prev,
              [accountId]: snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<JointAccountEntryRecord, 'id'>),
              })),
            }));
            markTruncated(
              `jointEntries:${accountId}`,
              'Joint account entries',
              QUERY_LIMITS.jointAccountEntries,
              snap.size
            );
          },
          (err) => {
            if (deletingJointAccountIdsRef.current.has(accountId)) return;
            try {
              handleFirestoreError(err, OperationType.LIST, ePath);
            } catch (wrapped) {
              onError(wrapped);
            }
          }
        )
      );

      const cPath = `jointAccounts/${accountId}/categories`;
      unsubs.push(
        onSnapshot(
          query(collection(db, cPath), limit(QUERY_LIMITS.jointAccountCategories)),
          (snap) => {
            const list: CustomCategoryRecord[] = snap.docs
              .map((d) => {
                const data = d.data();
                const kind: CustomCategoryKind = data.kind === 'income' ? 'income' : 'expense';
                return {
                  id: d.id,
                  ownerId: String(data.accountId || accountId),
                  name: String(data.name || ''),
                  kind,
                  hidden: Boolean(data.hidden),
                  createdAt: data.createdAt,
                  updatedAt: data.updatedAt,
                };
              })
              .filter((c) => Boolean(c.name))
              .sort((a, b) => a.name.localeCompare(b.name));
            setJointCategoriesByAccount((prev) => ({ ...prev, [accountId]: list }));
            markTruncated(
              `jointCategories:${accountId}`,
              'Joint account categories',
              QUERY_LIMITS.jointAccountCategories,
              snap.size
            );
          },
          (err) => {
            if (deletingJointAccountIdsRef.current.has(accountId)) return;
            try {
              handleFirestoreError(err, OperationType.LIST, cPath);
            } catch (wrapped) {
              onError(wrapped);
            }
          }
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [authReady, uid, userEmailLower, jointAccountIdsKey, user, onError]);

  const removeJointAccount = useCallback(
    async (
      accountId: string,
      memberIds: string[],
      entryIds: string[],
      categoryIds: string[] = []
    ) => {
      deletingJointAccountIdsRef.current.add(accountId);
      setConfirmedJointAccountIds((prev) => prev.filter((id) => id !== accountId));
      try {
        await deleteJointAccount(accountId, memberIds, entryIds, categoryIds);
      } catch (err) {
        deletingJointAccountIdsRef.current.delete(accountId);
        setConfirmedJointAccountIds((prev) =>
          prev.includes(accountId) ? prev : [...prev, accountId].sort()
        );
        throw err;
      }
      setJointAccounts((prev) => prev.filter((a) => a.id !== accountId));
      setJointMembersByAccount((prev) => {
        const next = { ...prev };
        delete next[accountId];
        return next;
      });
      setJointEntriesByAccount((prev) => {
        const next = { ...prev };
        delete next[accountId];
        return next;
      });
      setJointCategoriesByAccount((prev) => {
        const next = { ...prev };
        delete next[accountId];
        return next;
      });
      window.setTimeout(() => {
        deletingJointAccountIdsRef.current.delete(accountId);
      }, 5000);
    },
    []
  );

  return {
    jointAccounts,
    confirmedJointAccountIds,
    jointMembersByAccount,
    jointEntriesByAccount,
    jointCategoriesByAccount,
    removeJointAccount,
    truncatedItems: Object.values(truncated),
  };
}
