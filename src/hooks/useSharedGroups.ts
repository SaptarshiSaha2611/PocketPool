import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDocFromServer, limit, onSnapshot, query, where } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { QUERY_LIMITS } from '../lib/constants';
import { deleteSharedGroup, syncMemberUidIfNeeded } from '../lib/firestore/sharedGroups';
import type { GroupMemberRecord, GroupRecord, SharedExpenseRecord } from '../types';
import type { TruncationItem } from './usePersonalData';

function isPermissionDeniedError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'permission-denied'
  );
}

export function useSharedGroups(
  authReady: boolean,
  user: User | null,
  userEmailLower: string,
  onError: (err: unknown) => void
) {
  const uid = user?.uid ?? null;
  const [sharedGroups, setSharedGroups] = useState<GroupRecord[]>([]);
  const [confirmedSharedGroupIds, setConfirmedSharedGroupIds] = useState<string[]>([]);
  const [sharedGroupMembers, setSharedGroupMembers] = useState<Record<string, GroupMemberRecord[]>>({});
  const [sharedExpensesByGroup, setSharedExpensesByGroup] = useState<Record<string, SharedExpenseRecord[]>>({});
  const [truncated, setTruncated] = useState<Record<string, TruncationItem>>({});
  const syncedMemberIdsRef = useRef<Set<string>>(new Set());
  const deletingGroupIdsRef = useRef<Set<string>>(new Set());
  const checkingRevokedRef = useRef<Set<string>>(new Set());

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
    syncedMemberIdsRef.current.clear();
    deletingGroupIdsRef.current.clear();
    checkingRevokedRef.current.clear();
    if (!authReady || !uid || !userEmailLower) {
      setSharedGroups([]);
      setConfirmedSharedGroupIds([]);
      setSharedGroupMembers({});
      setSharedExpensesByGroup({});
      setTruncated({});
      return;
    }

    const path = 'sharedGroups';
    const q = query(
      collection(db, path),
      where('memberEmails', 'array-contains', userEmailLower),
      limit(QUERY_LIMITS.sharedGroups)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const activeDocs = snap.docs.filter((d) => !deletingGroupIdsRef.current.has(d.id));
        setSharedGroups(
          activeDocs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.createdByUid || ''),
              createdByUid: String(data.createdByUid || ''),
              name: String(data.name || ''),
              category: data.category,
              description: String(data.description || ''),
              defaultSplit: data.defaultSplit || 'equal',
              simplifyDebts: Boolean(data.simplifyDebts),
              memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails : [],
              isCollaborative: true,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            } as GroupRecord;
          })
        );
        setConfirmedSharedGroupIds(
          activeDocs
            .filter((d) => !d.metadata.hasPendingWrites)
            .map((d) => d.id)
            .sort()
        );
        markTruncated('sharedGroups', 'Shared groups', QUERY_LIMITS.sharedGroups, snap.size);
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

  const sharedGroupIdsKey = useMemo(
    () => confirmedSharedGroupIds.join(','),
    [confirmedSharedGroupIds]
  );

  useEffect(() => {
    if (!authReady || !uid || !userEmailLower || !sharedGroupIdsKey) {
      setSharedGroupMembers({});
      setSharedExpensesByGroup({});
      return;
    }
    let cancelled = false;
    const ids = sharedGroupIdsKey.split(',').filter(Boolean);
    const unsubs: Array<() => void> = [];

    const pruneGroup = (groupId: string) => {
      setConfirmedSharedGroupIds((prev) => prev.filter((id) => id !== groupId));
      setSharedGroups((prev) => prev.filter((g) => g.id !== groupId));
      setSharedGroupMembers((prev) => {
        if (!(groupId in prev)) return prev;
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
      setSharedExpensesByGroup((prev) => {
        if (!(groupId in prev)) return prev;
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
    };

    const handleSubcollectionError = (groupId: string, targetPath: string, err: unknown) => {
      if (cancelled || deletingGroupIdsRef.current.has(groupId)) return;

      if (isPermissionDeniedError(err)) {
        if (checkingRevokedRef.current.has(groupId)) return;
        checkingRevokedRef.current.add(groupId);
        void (async () => {
          try {
            const parentSnap = await getDocFromServer(doc(db, 'sharedGroups', groupId));
            if (cancelled || deletingGroupIdsRef.current.has(groupId)) return;
            if (!parentSnap.exists()) {
              pruneGroup(groupId);
              return;
            }
            const data = parentSnap.data();
            const memberEmails = Array.isArray(data.memberEmails)
              ? data.memberEmails.map((e: unknown) => String(e || '').trim().toLowerCase())
              : [];
            const isStillMember =
              data.createdByUid === uid || memberEmails.includes(userEmailLower);
            if (!isStillMember) {
              pruneGroup(groupId);
              return;
            }
          } catch (checkErr) {
            if (cancelled || deletingGroupIdsRef.current.has(groupId)) return;
            if (isPermissionDeniedError(checkErr)) {
              pruneGroup(groupId);
              return;
            }
          } finally {
            checkingRevokedRef.current.delete(groupId);
          }
          if (cancelled || deletingGroupIdsRef.current.has(groupId)) return;
          try {
            handleFirestoreError(err, OperationType.LIST, targetPath);
          } catch (wrapped) {
            onError(wrapped);
          }
        })();
        return;
      }

      try {
        handleFirestoreError(err, OperationType.LIST, targetPath);
      } catch (wrapped) {
        onError(wrapped);
      }
    };

    for (const groupId of ids) {
      const mPath = `sharedGroups/${groupId}/members`;
      unsubs.push(
        onSnapshot(
          query(collection(db, mPath), limit(QUERY_LIMITS.sharedGroupMembers)),
          (snap) => {
            checkingRevokedRef.current.delete(groupId);
            const list: GroupMemberRecord[] = snap.docs.map((d) => {
              const data = d.data();
              const email = String(data.email || '').trim().toLowerCase();
              const isSelf = Boolean(email) && email === userEmailLower;
              const rec: GroupMemberRecord = {
                id: d.id,
                ownerId: uid,
                groupId,
                name: String(data.name || 'Member'),
                email,
                isSelf,
                uid: String(data.uid || ''),
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              };
              if (
                user &&
                isSelf &&
                !rec.uid &&
                !syncedMemberIdsRef.current.has(`${groupId}:${d.id}`)
              ) {
                syncedMemberIdsRef.current.add(`${groupId}:${d.id}`);
                void syncMemberUidIfNeeded(groupId, rec, user).catch(console.error);
              }
              return rec;
            });
            setSharedGroupMembers((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => handleSubcollectionError(groupId, mPath, err)
        )
      );

      const ePath = `sharedGroups/${groupId}/expenses`;
      unsubs.push(
        onSnapshot(
          query(collection(db, ePath), limit(QUERY_LIMITS.sharedGroupExpenses)),
          (snap) => {
            checkingRevokedRef.current.delete(groupId);
            setSharedExpensesByGroup((prev) => ({
              ...prev,
              [groupId]: snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<SharedExpenseRecord, 'id'>),
              })),
            }));
            markTruncated(
              `sharedExpenses:${groupId}`,
              'Shared group expenses',
              QUERY_LIMITS.sharedGroupExpenses,
              snap.size
            );
          },
          (err) => handleSubcollectionError(groupId, ePath, err)
        )
      );
    }

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, userEmailLower, sharedGroupIdsKey, user, onError]);

  const removeCollaborativeGroup = useCallback(
    async (groupId: string, memberIds: string[]) => {
      deletingGroupIdsRef.current.add(groupId);
      setConfirmedSharedGroupIds((prev) => prev.filter((id) => id !== groupId));
      try {
        const expenseIds = (sharedExpensesByGroup[groupId] || []).map((e) => e.id);
        await deleteSharedGroup(groupId, memberIds, expenseIds);
      } catch (err) {
        deletingGroupIdsRef.current.delete(groupId);
        setConfirmedSharedGroupIds((prev) =>
          prev.includes(groupId) ? prev : [...prev, groupId].sort()
        );
        throw err;
      }
      setSharedGroups((prev) => prev.filter((g) => g.id !== groupId));
      setSharedGroupMembers((prev) => {
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
      setSharedExpensesByGroup((prev) => {
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
      window.setTimeout(() => {
        deletingGroupIdsRef.current.delete(groupId);
      }, 5000);
    },
    [sharedExpensesByGroup]
  );

  return {
    sharedGroups,
    sharedGroupMembers,
    sharedExpensesByGroup,
    removeCollaborativeGroup,
    truncatedItems: Object.values(truncated),
  };
}
