import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { QUERY_LIMITS } from '../lib/constants';
import { todayIsoDate } from '../lib/validation';
import type { RecurringRuleRecord } from '../types';
import type { TruncationItem } from './usePersonalData';

export function useRecurringRules(
  authReady: boolean,
  uid: string | null,
  confirmedJointAccountIds: string[],
  onError: (err: unknown) => void
) {
  const [recurringRules, setRecurringRules] = useState<RecurringRuleRecord[]>([]);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [truncatedItem, setTruncatedItem] = useState<TruncationItem | null>(null);

  useEffect(() => {
    if (!authReady || !uid) {
      setRecurringRules([]);
      setRecurringLoaded(false);
      setTruncatedItem(null);
      return;
    }

    const recPath = `users/${uid}/recurringRules`;
    const unsub = onSnapshot(
      query(collection(db, recPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.recurringRules)),
      (snap) => {
        setRecurringRules(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RecurringRuleRecord, 'id'>),
          }))
        );
        setRecurringLoaded(true);
        setTruncatedItem(
          snap.size >= QUERY_LIMITS.recurringRules
            ? { key: 'recurringRules', label: 'Recurring rules', limit: QUERY_LIMITS.recurringRules }
            : null
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, recPath);
        } catch (wrapped) {
          onError(wrapped);
        }
      }
    );

    return unsub;
  }, [authReady, uid, onError]);

  const pendingRecurringRules = useMemo<RecurringRuleRecord[]>(() => {
    if (!authReady || !uid || !recurringLoaded) return [];
    const today = todayIsoDate();
    const availableJointIds = new Set(confirmedJointAccountIds);
    return recurringRules
      .filter((r) => {
        if (!r.enabled || !r.nextDueDate || r.nextDueDate > today) return false;
        if (r.targetType === 'joint' && !availableJointIds.has(r.targetAccountId)) return false;
        return true;
      })
      .sort((a, b) => (a.nextDueDate < b.nextDueDate ? -1 : a.nextDueDate > b.nextDueDate ? 1 : 0));
  }, [authReady, uid, recurringLoaded, recurringRules, confirmedJointAccountIds]);

  const pendingBannerKey = useMemo(
    () => pendingRecurringRules.map((r) => `${r.id}:${r.nextDueDate}`).join('|'),
    [pendingRecurringRules]
  );

  return {
    recurringRules,
    recurringLoaded,
    pendingRecurringRules,
    pendingBannerKey,
    truncatedItems: truncatedItem ? [truncatedItem] : [],
  };
}
