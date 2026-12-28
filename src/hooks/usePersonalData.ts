import { useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { QUERY_LIMITS } from '../lib/constants';
import type {
  BudgetRecord,
  CreditCardPaymentRecord,
  CreditCardRecord,
  CustomCategoryRecord,
  FriendRecord,
  GroupMemberRecord,
  GroupRecord,
  QuickPresetRecord,
  RecurringDepositRecord,
  TransactionRecord,
  UserSettings,
} from '../types';

export interface TruncationItem {
  key: string;
  label: string;
  limit: number;
}

const DEFAULT_SETTINGS: UserSettings = {
  ownerId: '',
  currency: 'USD',
  monthlyIncomeGoal: 6000,
};

export function usePersonalData(
  authReady: boolean,
  uid: string | null,
  onError: (err: unknown) => void
) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [personalTransactions, setPersonalTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [legacyGroups, setLegacyGroups] = useState<GroupRecord[]>([]);
  const [legacyGroupMembers, setLegacyGroupMembers] = useState<Record<string, GroupMemberRecord[]>>({});
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategoryRecord[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardRecord[]>([]);
  const [creditCardPayments, setCreditCardPayments] = useState<CreditCardPaymentRecord[]>([]);
  const [recurringDeposits, setRecurringDeposits] = useState<RecurringDepositRecord[]>([]);
  const [quickPresets, setQuickPresets] = useState<QuickPresetRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [truncated, setTruncated] = useState<Record<string, TruncationItem>>({});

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
    if (!authReady || !uid) {
      setPersonalTransactions([]);
      setBudgets([]);
      setLegacyGroups([]);
      setLegacyGroupMembers({});
      setFriends([]);
      setCustomCategories([]);
      setCreditCards([]);
      setCreditCardPayments([]);
      setRecurringDeposits([]);
      setQuickPresets([]);
      setTruncated({});
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const reportError = (op: OperationType, path: string, err: unknown) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    };

    const prefPath = `users/${uid}/settings/preferences`;
    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserSettings;
          setSettings({
            ownerId: data.ownerId,
            currency: data.currency || 'USD',
            monthlyIncomeGoal: typeof data.monthlyIncomeGoal === 'number' ? data.monthlyIncomeGoal : 0,
          });
        }
      },
      (err) => reportError(OperationType.GET, prefPath, err)
    );

    const txPath = `users/${uid}/transactions`;
    const unsubTx = onSnapshot(
      query(collection(db, txPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.transactions)),
      (snap) => {
        setPersonalTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
        );
        markTruncated('transactions', 'Personal transactions', QUERY_LIMITS.transactions, snap.size);
        setDataLoading(false);
      },
      (err) => {
        setDataLoading(false);
        reportError(OperationType.LIST, txPath, err);
      }
    );

    const budgetPath = `users/${uid}/budgets`;
    const unsubBudgets = onSnapshot(
      query(collection(db, budgetPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.budgets)),
      (snap) => {
        setBudgets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BudgetRecord, 'id'>) })));
        markTruncated('budgets', 'Budgets', QUERY_LIMITS.budgets, snap.size);
      },
      (err) => reportError(OperationType.LIST, budgetPath, err)
    );

    const groupPath = `users/${uid}/groups`;
    const unsubGroups = onSnapshot(
      query(collection(db, groupPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.groups)),
      (snap) => {
        setLegacyGroups(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GroupRecord, 'id'>),
            isCollaborative: false,
          }))
        );
        markTruncated('legacyGroups', 'Legacy groups', QUERY_LIMITS.groups, snap.size);
      },
      (err) => reportError(OperationType.LIST, groupPath, err)
    );

    const friendPath = `users/${uid}/friends`;
    const unsubFriends = onSnapshot(
      query(collection(db, friendPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.friends)),
      (snap) => {
        setFriends(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRecord, 'id'>) })));
        markTruncated('friends', 'Friends', QUERY_LIMITS.friends, snap.size);
      },
      (err) => reportError(OperationType.LIST, friendPath, err)
    );

    const catPath = `users/${uid}/categories`;
    const unsubCategories = onSnapshot(
      query(collection(db, catPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.categories)),
      (snap) => {
        setCustomCategories(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomCategoryRecord, 'id'>) }))
        );
        markTruncated('categories', 'Custom categories', QUERY_LIMITS.categories, snap.size);
      },
      (err) => reportError(OperationType.LIST, catPath, err)
    );

    const presetPath = `users/${uid}/quickPresets`;
    const unsubPresets = onSnapshot(
      query(collection(db, presetPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.quickPresets)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<QuickPresetRecord, 'id'>),
        }));
        items.sort((a, b) => a.title.localeCompare(b.title));
        setQuickPresets(items);
        markTruncated('quickPresets', 'Quick add buttons', QUERY_LIMITS.quickPresets, snap.size);
      },
      (err) => reportError(OperationType.LIST, presetPath, err)
    );

    const cardPath = `users/${uid}/creditCards`;
    const unsubCreditCards = onSnapshot(
      query(collection(db, cardPath), where('ownerId', '==', uid), limit(QUERY_LIMITS.creditCards)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CreditCardRecord, 'id'>),
        }));
        items.sort((a, b) => a.name.localeCompare(b.name));
        setCreditCards(items);
        markTruncated('creditCards', 'Saved credit cards', QUERY_LIMITS.creditCards, snap.size);
      },
      (err) => reportError(OperationType.LIST, cardPath, err)
    );

    const cardPaymentPath = `users/${uid}/creditCardPayments`;
    const unsubCardPayments = onSnapshot(
      query(
        collection(db, cardPaymentPath),
        where('ownerId', '==', uid),
        limit(QUERY_LIMITS.creditCardPayments)
      ),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CreditCardPaymentRecord, 'id'>),
        }));
        setCreditCardPayments(items);
        markTruncated(
          'creditCardPayments',
          'Credit card payments',
          QUERY_LIMITS.creditCardPayments,
          snap.size
        );
      },
      (err) => reportError(OperationType.LIST, cardPaymentPath, err)
    );

    const rdPath = `users/${uid}/recurringDeposits`;
    const unsubRecurringDeposits = onSnapshot(
      query(
        collection(db, rdPath),
        where('ownerId', '==', uid),
        limit(QUERY_LIMITS.recurringDeposits)
      ),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RecurringDepositRecord, 'id'>),
        }));
        items.sort((a, b) => a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name));
        setRecurringDeposits(items);
        markTruncated(
          'recurringDeposits',
          'Recurring deposits',
          QUERY_LIMITS.recurringDeposits,
          snap.size
        );
      },
      (err) => reportError(OperationType.LIST, rdPath, err)
    );

    return () => {
      unsubSettings();
      unsubTx();
      unsubBudgets();
      unsubGroups();
      unsubFriends();
      unsubCategories();
      unsubPresets();
      unsubCreditCards();
      unsubCardPayments();
      unsubRecurringDeposits();
    };
  }, [authReady, uid, onError]);

  const legacyGroupIdsKey = useMemo(
    () => legacyGroups.map((g) => g.id).sort().join(','),
    [legacyGroups]
  );

  useEffect(() => {
    if (!authReady || !uid || !legacyGroupIdsKey) {
      setLegacyGroupMembers({});
      return;
    }
    const ids = legacyGroupIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((groupId) => {
      const mPath = `users/${uid}/groups/${groupId}/members`;
      return onSnapshot(
        query(
          collection(db, mPath),
          where('ownerId', '==', uid),
          where('groupId', '==', groupId),
          limit(QUERY_LIMITS.sharedGroupMembers)
        ),
        (snap) => {
          setLegacyGroupMembers((prev) => ({
            ...prev,
            [groupId]: snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<GroupMemberRecord, 'id'>),
            })),
          }));
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, mPath);
          } catch (wrapped) {
            onError(wrapped);
          }
        }
      );
    });
    return () => unsubs.forEach((u) => u());
  }, [authReady, uid, legacyGroupIdsKey, onError]);

  return {
    settings,
    setSettings,
    personalTransactions,
    budgets,
    legacyGroups,
    legacyGroupMembers,
    friends,
    customCategories,
    creditCards,
    creditCardPayments,
    recurringDeposits,
    quickPresets,
    dataLoading,
    truncatedItems: Object.values(truncated),
  };
}
